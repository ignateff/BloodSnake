// Minimal browser host for the BloodSnake Wasm surface (pkg/ui/web ABI v2).
// The stock window.js loads the module and pulls frame planes, render.js paints
// quads and text runs; this file adds the pieces the stock host.js lacks for
// BloodSnake: triangle and ink-stroke drawing, Enter/arrow keys, and restarting
// the surface after a QUIT frame.
import { openWindow } from './window.js'
import { drawQuads2d, labels, decodeHalf } from './render.js'
import { STRIDE, QUAD, EV, QUAD_OVERLAY, QUAD_OVERLAY_BAND_MASK, NO_CLIP } from './abi.js'

const W = 640, H = 480
const surface = document.getElementById('surface')
const back = document.getElementById('back')
const labelCanvas = document.getElementById('labels')
const hint = document.getElementById('hint')
const errorEl = document.getElementById('error')
const ctx = back.getContext('2d')
const ink = labelCanvas.getContext('2d')
const scale = Math.min(devicePixelRatio || 1, 3)
for (const canvas of [back, labelCanvas]) {
  canvas.width = W * scale
  canvas.height = H * scale
}

const wasmUrl = new URL('./surface.wasm', import.meta.url).href
const bytes = await (await fetch(wasmUrl)).arrayBuffer()

const HINT_IDLE = 'Кликните по игре, чтобы управлять'
const HINT_ACTIVE = 'Игра активна: WASD / стрелки — движение, Enter — выбрать, Space — пауза, Esc — меню'

function linToSrgbByte(c) {
  if (!(c > 0)) return 0
  if (c >= 1) return 255
  const s = c < 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055
  return Math.min(255, Math.max(0, Math.round(255 * s)))
}

// Linear premultiplied sRGB half4 packed as two little-endian u32 words.
function cssInk(k0, k1) {
  const a = decodeHalf(k1 >>> 16)
  if (!(a > 0) || !Number.isFinite(a)) return null
  const r = linToSrgbByte(decodeHalf(k0 & 0xffff) / a)
  const g = linToSrgbByte(decodeHalf(k0 >>> 16) / a)
  const b = linToSrgbByte(decodeHalf(k1 & 0xffff) / a)
  return `rgba(${r},${g},${b},${Math.min(1, a)})`
}

// TriInst: a,b,c float2; ink_a..c f16x4; meta [clip, flags, 0, 0].
// The field background is black triangles, so they must be painted after the
// base quads (panel/board) and before strokes (grid and CRT scanlines).
function drawTris(g, frame) {
  const count = Math.min(frame.triCount, Math.floor(frame.tris.byteLength / STRIDE.tri))
  if (!(count > 0)) return
  const dv = new DataView(frame.tris.buffer, frame.tris.byteOffset, count * STRIDE.tri)
  g.globalAlpha = 1
  for (let i = 0; i < count; i++) {
    const p = i * STRIDE.tri
    const clip = dv.getUint32(p + 48, true)
    const flags = dv.getUint32(p + 52, true)
    if (clip !== NO_CLIP || (flags & QUAD_OVERLAY)) continue
    const col = cssInk(dv.getUint32(p + 24, true), dv.getUint32(p + 28, true))
    if (!col) continue
    g.fillStyle = col
    g.beginPath()
    g.moveTo(dv.getFloat32(p, true), dv.getFloat32(p + 4, true))
    g.lineTo(dv.getFloat32(p + 8, true), dv.getFloat32(p + 12, true))
    g.lineTo(dv.getFloat32(p + 16, true), dv.getFloat32(p + 20, true))
    g.closePath()
    g.fill()
  }
}

// StrokeInst: p0, ctrl, p1, halfwidth float4; arc f16x4; ink f16x4; meta [clip, flags, cap/dash, kind].
// BloodSnake only emits plain axis-aligned ink strokes; group clipping mirrors site/Ui.tsx.
function drawStrokes(g, frame) {
  const count = Math.min(frame.strokeCount, Math.floor(frame.strokes.byteLength / STRIDE.stroke))
  if (!(count > 0)) return
  const dv = new DataView(frame.strokes.buffer, frame.strokes.byteOffset, count * STRIDE.stroke)
  const clipCount = frame.clips && frame.clipCount > 0
    ? Math.min(frame.clipCount, Math.floor(frame.clips.byteLength / STRIDE.clip))
    : 0
  const clipDv = clipCount > 0
    ? new DataView(frame.clips.buffer, frame.clips.byteOffset, clipCount * STRIDE.clip)
    : null
  g.globalAlpha = 1
  for (let i = 0; i < count; i++) {
    const p = i * STRIDE.stroke
    if (dv.getUint32(p + 60, true) !== 0) continue
    const x0 = dv.getFloat32(p, true), y0 = dv.getFloat32(p + 4, true)
    const x1 = dv.getFloat32(p + 16, true), y1 = dv.getFloat32(p + 20, true)
    const hw = dv.getFloat32(p + 24, true)
    if (!(hw > 0)) continue
    let rx, ry, rw, rh
    if (Math.abs(y1 - y0) <= 0.001) {
      rx = Math.min(x0, x1); rw = Math.abs(x1 - x0)
      ry = y0 - hw; rh = hw * 2
    } else if (Math.abs(x1 - x0) <= 0.001) {
      rx = x0 - hw; rw = hw * 2
      ry = Math.min(y0, y1); rh = Math.abs(y1 - y0)
    } else {
      continue
    }
    if (!(rw > 0 && rh > 0)) continue
    const col = cssInk(dv.getUint32(p + 40, true), dv.getUint32(p + 44, true))
    if (!col) continue
    g.fillStyle = col
    const clip = dv.getUint32(p + 48, true)
    if (clip !== NO_CLIP && clipDv && clip < clipCount) {
      const cp = clip * STRIDE.clip
      g.save()
      g.beginPath()
      g.rect(
        clipDv.getFloat32(cp, true), clipDv.getFloat32(cp + 4, true),
        clipDv.getFloat32(cp + 8, true), clipDv.getFloat32(cp + 12, true),
      )
      g.clip()
      g.fillRect(rx, ry, rw, rh)
      g.restore()
    } else {
      g.fillRect(rx, ry, rw, rh)
    }
  }
}

// BloodSnake marks overlay quads either with QUAD_OVERLAY or with overlay band > 0
// (flags=0x100 for band 1), so split the plane to inject tris/strokes between layers.
function splitQuads(frame) {
  const count = Math.min(frame.count, Math.floor(frame.quads.byteLength / STRIDE.quad))
  let base = new Uint8Array(0), over = new Uint8Array(0), bn = 0, on = 0
  const src = frame.quads
  for (let i = 0; i < count; i++) {
    const p = i * STRIDE.quad
    const flags = new DataView(src.buffer, src.byteOffset + p, STRIDE.quad).getUint32(QUAD.flags, true)
    const upper = (flags & QUAD_OVERLAY) !== 0 || ((flags & QUAD_OVERLAY_BAND_MASK) >>> 8) > 0
    let dst = upper ? over : base
    const used = upper ? on : bn
    const need = used + STRIDE.quad
    if (dst.length < need) {
      const next = new Uint8Array(Math.max(need, dst.length * 2, STRIDE.quad * 8))
      next.set(dst)
      if (upper) over = next; else base = next
      dst = next
    }
    dst.set(src.subarray(p, p + STRIDE.quad), used)
    if (upper) on += STRIDE.quad; else bn += STRIDE.quad
  }
  return [
    { ...frame, quads: base, count: bn / STRIDE.quad },
    { ...frame, quads: over, count: on / STRIDE.quad },
  ]
}

// Draw order matters: base quads, field triangles (black background + walls),
// ink strokes (grid + CRT scanlines), overlay quads (menus/panels), then text.
function paint(frame) {
  const [base, over] = splitQuads(frame)
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalAlpha = 1
  ctx.clearRect(0, 0, back.width, back.height)
  drawQuads2d(ctx, base, W, H, scale, 'all', false)
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  ctx.globalAlpha = 1
  drawTris(ctx, frame)
  drawStrokes(ctx, frame)
  drawQuads2d(ctx, over, W, H, scale, 'all', false)
  labels(ink, frame.runs, W, H, scale, 'all', true)
}

const KEY_CODES = {
  Enter: 13,
  Escape: 27,
  Backspace: 127,
  ArrowUp: 0xF700,
  ArrowDown: 0xF701,
  ArrowLeft: 0xF702,
  ArrowRight: 0xF703,
}

// ── Звук: короткие ретро-бипы через Web Audio API ───────────────────────────
// Blood-wasm отдаёт звуковые события битовой маской (bit i = sound.Event i):
// 0 Eat, 1 LevelUp, 2 GameOver, 3 Win, 4 MenuMove, 5 Start, 6 Pause, 7 Resume.
// Тоны повторяют sound.blood (tones_for): квадратная волна 50%, атака 2 мс,
// спад 5 мс, амплитуда 0.28; без внешних файлов, библиотек и CDN.
const SOUND_KEYS = ['Eat', 'LevelUp', 'GameOver', 'Win', 'MenuMove', 'Start', 'Pause', 'Resume']
const SOUND_TONES = {
  Eat: [[880, 70]],
  LevelUp: [[660, 70], [990, 110]],
  GameOver: [[330, 140], [220, 140], [165, 220]],
  Win: [[523, 100], [659, 100], [784, 100], [1047, 160]],
  MenuMove: [[660, 35]],
  Start: [[880, 90]],
  Pause: [[440, 70]],
  Resume: [[660, 70]],
}
const SOUND_AMPLITUDE = 0.28

let audioCtx = null
let audioBroken = false

// Creates/resumes AudioContext only from a user gesture; failures silence audio.
function unlockAudio() {
  if (audioBroken) return
  try {
    if (!audioCtx) {
      const Ctor = window.AudioContext || window.webkitAudioContext
      if (!Ctor) { audioBroken = true; return }
      audioCtx = new Ctor()
    }
    if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
      const p = audioCtx.resume()
      if (p && typeof p.catch === 'function') p.catch(() => {})
    }
  } catch (err) {
    audioBroken = true
    audioCtx = null
  }
}

function scheduleTone(ctx, freq, durationMs, startAt) {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  const dur = Math.max(durationMs, 1) / 1000
  const end = startAt + dur
  const attack = Math.min(dur / 4, 0.002)
  const release = Math.min(dur / 4, 0.005)
  osc.type = 'square'
  osc.frequency.setValueAtTime(freq, startAt)
  gain.gain.setValueAtTime(0, startAt)
  gain.gain.linearRampToValueAtTime(SOUND_AMPLITUDE, startAt + attack)
  gain.gain.setValueAtTime(SOUND_AMPLITUDE, Math.max(startAt + attack, end - release))
  gain.gain.linearRampToValueAtTime(0, end)
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(startAt)
  osc.stop(end + 0.001)
  osc.onended = () => {
    try { osc.disconnect(); gain.disconnect() } catch {}
  }
}

function playSoundMask(mask) {
  if (!mask || !audioCtx || audioBroken) return
  try {
    if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
      const p = audioCtx.resume()
      if (p && typeof p.catch === 'function') p.catch(() => {})
    }
    const now = audioCtx.currentTime
    let offset = 0
    for (let i = 0; i < SOUND_KEYS.length; i++) {
      if (!(mask & (1 << i))) continue
      for (const [freq, ms] of SOUND_TONES[SOUND_KEYS[i]]) {
        scheduleTone(audioCtx, freq, ms, now + offset)
        offset += ms / 1000
      }
    }
  } catch (err) {
    // Any Web Audio failure disables sound silently; the game keeps running.
    audioBroken = true
    const dead = audioCtx
    audioCtx = null
    try { if (dead) dead.close() } catch {}
  }
}

function drainSoundEvents() {
  if (!ui || typeof ui.soundEvents !== 'function') return 0
  try { return ui.soundEvents() >>> 0 } catch (err) { return 0 }
}

let ui = null, raf = 0, timer = 0, stopped = true, generation = 0

function cancelTimers() {
  if (raf) { cancelAnimationFrame(raf); raf = 0 }
  if (timer) { clearTimeout(timer); timer = 0 }
}

function setHint(text) {
  if (hint) hint.textContent = text
}

function showError(err) {
  console.error(err)
  if (errorEl) {
    errorEl.hidden = false
    errorEl.textContent = String(err && err.message ? err.message : err)
  }
}

async function boot() {
  const gen = ++generation
  stopped = true
  cancelTimers()
  try {
    const next = await openWindow(bytes, W, H, matchMedia('(prefers-reduced-motion: reduce)').matches)
    if (gen !== generation) { next.close(); return }
    ui = next
    stopped = false
    send()
  } catch (err) {
    showError(err)
  }
}

// window.js converts the millisecond timestamp to nanoseconds (msToNs) internally.
function send(kind = 0, mods = 0, a = 0, b = 0, now = performance.now()) {
  if (!ui || ui.dead || stopped) return
  let frame
  try {
    frame = ui.step(now, kind, mods, a, b)
  } catch (err) {
    stopped = true
    cancelTimers()
    showError(err)
    return
  }
  playSoundMask(drainSoundEvents())
  cancelTimers()
  if (frame.quit) {
    stopped = true
    const old = ui
    ui = null
    try { old.close() } catch {}
    timer = setTimeout(() => { timer = 0; boot() }, 250)
    return
  }
  paint(frame)
  const wakeup = frame.wakeup
  if (wakeup.kind === 'now') {
    raf = requestAnimationFrame(() => { raf = 0; send() })
  } else if (wakeup.kind === 'at') {
    const wait = Math.max(0, Math.min(wakeup.deadline - performance.now(), 2147483647))
    timer = setTimeout(() => { timer = 0; send() }, wait)
  }
}

window.addEventListener('keydown', e => {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return
  if (!surface.contains(document.activeElement)) return
  const code = e.key.length === 1 ? e.key.codePointAt(0) : KEY_CODES[e.key]
  if (code === undefined) return
  e.preventDefault()
  if (!e.repeat) {
    unlockAudio()
    send(EV.key, e.shiftKey ? 2 : 0, code)
  }
})

surface.addEventListener('pointerdown', () => {
  unlockAudio()
  surface.focus({ preventScroll: true })
})
surface.addEventListener('focus', () => setHint(HINT_ACTIVE))
surface.addEventListener('blur', () => {
  setHint(HINT_IDLE)
  if (ui && !ui.dead && !stopped) send(EV.blur)
})

boot()
