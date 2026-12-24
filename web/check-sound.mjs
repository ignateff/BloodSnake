// E2E-проверка звука веб-демо BloodSnake в Chromium (Playwright).
//
// Что проверяется:
//  - до первого жеста AudioContext не создаётся;
//  - после клика/клавиши создаётся AudioContext и осцилляторы запускаются на
//    события MenuMove, Start, Pause, Resume, Eat, GameOver;
//  - лендинг и iframe без горизонтальной/вертикальной прокрутки, тексты актуальны;
//  - при исключении в AudioContext игра работает дальше без ошибок консоли;
//  - консоль без ошибок, сетевых 404 нет.
//
// Запуск (из корня репозитория, нужен Playwright с Chromium):
//   cd docs && python3 -m http.server 8000        # в отдельном терминале
//   BASE_URL=http://127.0.0.1:8000/ node web/check-sound.mjs
// Если Playwright установлен нестандартно:
//   PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs ...
// Скриншот игры после Game Over: CHECK_SCREENSHOT=docs/research/web-sound-check.png.
//
// Слышимая проверка бипов требует ручного запуска в браузере с аудиоустройством.

import assert from 'node:assert/strict'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8000/'
const PLAYWRIGHT = process.env.PLAYWRIGHT_MODULE || 'playwright'
const { chromium } = await import(PLAYWRIGHT)

// Считает AudioContext, запуски осцилляторов и частоты, не меняя поведение Web Audio.
const initAudio = () => {
  const stats = { contexts: 0, osc: 0, freqs: [], types: [], states: [] }
  window.__audio = stats
  const Orig = window.AudioContext
  if (!Orig) return
  const Wrapped = function (...args) {
    const ctx = new Orig(...args)
    stats.contexts++
    stats.states.push(ctx.state)
    ctx.addEventListener('statechange', () => stats.states.push(ctx.state))
    return ctx
  }
  Wrapped.prototype = Orig.prototype
  window.AudioContext = Wrapped
  const origCreate = Orig.prototype.createOscillator
  Orig.prototype.createOscillator = function () {
    const osc = origCreate.call(this)
    const setVal = osc.frequency.setValueAtTime.bind(osc.frequency)
    osc.frequency.setValueAtTime = (v, t) => { stats.freqs.push(v); return setVal(v, t) }
    const start = osc.start.bind(osc)
    osc.start = (w) => { stats.osc++; stats.types.push(osc.type); return start(w) }
    return osc
  }
}

const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
const errors = []
const badResponses = []
const track = (page) => {
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', e => errors.push('pageerror: ' + e.message))
  page.on('response', r => { if (r.status() >= 400) badResponses.push(r.status() + ' ' + r.url()) })
  return page
}
const audioOf = (target) => target.evaluate(() => JSON.parse(JSON.stringify(window.__audio)))
const deltaFreqs = (before, after) => after.freqs.slice(before.freqs.length)
const deltaOsc = (before, after) => after.osc - before.osc
const scrollOf = (target) => target.evaluate(() => ({
  scrollW: document.documentElement.scrollWidth,
  clientW: document.documentElement.clientWidth,
  scrollH: document.documentElement.scrollHeight,
  clientH: document.documentElement.clientHeight,
}))
const say = (s) => console.log(s)

// ── 1. Лендинг и iframe: жесты, меню, старт, пауза, продолжение, Game Over ──
const page = track(await context.newPage())
await page.addInitScript(initAudio)
await page.goto(BASE, { waitUntil: 'networkidle' })
const frameEl = page.locator('.game-frame iframe')
await frameEl.waitFor()
const frame = await (await frameEl.elementHandle()).contentFrame()
await frame.waitForSelector('#surface')
await page.waitForTimeout(400)

say('=== Лендинг + iframe (desktop 1280x900) ===')
const landingText = await page.locator('body').innerText()
assert(!/без звука/i.test(landingText), 'На лендинге остался текст «без звука»')
assert(/Web Audio API/i.test(landingText), 'На лендинге нет описания Web Audio API')
const landingScroll = await scrollOf(page)
assert(landingScroll.scrollW <= landingScroll.clientW, 'Горизонтальная прокрутка лендинга')
const frameScroll = await scrollOf(frame)
assert(frameScroll.scrollW <= frameScroll.clientW && frameScroll.scrollH <= frameScroll.clientH,
  'Прокрутка внутри iframe: ' + JSON.stringify(frameScroll))
say('тексты лендинга: «без звука» нет, Web Audio API есть')
say('scroll лендинга=' + JSON.stringify(landingScroll) + ' iframe=' + JSON.stringify(frameScroll))

let a0 = await audioOf(frame)
assert.equal(a0.contexts, 0, 'AudioContext создан до жеста')
assert.equal(a0.osc, 0, 'Осциллятор запущен до жеста')
say('до жеста: contexts=0 osc=0')

await frame.locator('#surface').click()
await page.waitForTimeout(120)
let a1 = await audioOf(frame)
assert.equal(a1.contexts, 1, 'AudioContext не создан после клика')
say('после клика: contexts=1 state=' + a1.states.join('>'))

await frame.locator('#surface').press('ArrowRight')
await page.waitForTimeout(80)
let a2 = await audioOf(frame)
assert.equal(deltaOsc(a1, a2), 1)
assert.deepEqual(deltaFreqs(a1, a2), [660])
say('ArrowRight (MenuMove): +1 осциллятор, 660 Hz')
await frame.locator('#surface').press('ArrowLeft')
await page.waitForTimeout(80)
let a3 = await audioOf(frame)
assert.equal(deltaOsc(a2, a3), 1)
assert.deepEqual(deltaFreqs(a2, a3), [660])
say('ArrowLeft (MenuMove): +1 осциллятор, 660 Hz')
await frame.locator('#surface').press('Enter')
await page.waitForTimeout(80)
let a4 = await audioOf(frame)
assert.equal(deltaOsc(a3, a4), 1)
assert.deepEqual(deltaFreqs(a3, a4), [880])
say('Enter (Start): +1 осциллятор, 880 Hz')
await frame.locator('#surface').press('Space')
await page.waitForTimeout(80)
let a5 = await audioOf(frame)
assert.equal(deltaOsc(a4, a5), 1)
assert.deepEqual(deltaFreqs(a4, a5), [440])
say('Space (Pause): +1 осциллятор, 440 Hz')
await frame.locator('#surface').press('Space')
await page.waitForTimeout(80)
let a6 = await audioOf(frame)
assert.equal(deltaOsc(a5, a6), 1)
assert.deepEqual(deltaFreqs(a5, a6), [660])
say('Space (Resume): +1 осциллятор, 660 Hz')

// Змейка стартует в центре вправо с интервалом 180 мс и врезается в стену.
await page.waitForTimeout(3200)
let a7 = await audioOf(frame)
assert.equal(deltaOsc(a6, a7), 3)
assert.deepEqual(deltaFreqs(a6, a7), [330, 220, 165])
assert(a7.types.every(t => t === 'square'), 'Ожидалась квадратная волна')
say('Game Over: +3 осциллятора, 330/220/165 Hz; всего osc=' + a7.osc + ' (square)')
assert(await frame.locator('#error').evaluate(e => e.hidden), 'Показана ошибка ошибки на канвасе')
if (process.env.CHECK_SCREENSHOT) {
  await page.screenshot({ path: process.env.CHECK_SCREENSHOT, fullPage: false })
  say('скриншот: ' + process.env.CHECK_SCREENSHOT)
}

// ── 2. Мобильный вьюпорт лендинга (фиксы #19: без прокрутки iframe) ─────────
const mobile = track(await context.newPage())
await mobile.setViewportSize({ width: 390, height: 844 })
await mobile.goto(BASE, { waitUntil: 'networkidle' })
const mobileFrameEl = mobile.locator('.game-frame iframe')
await mobileFrameEl.waitFor()
const mobileFrame = await (await mobileFrameEl.elementHandle()).contentFrame()
await mobileFrame.waitForSelector('#surface')
await mobile.waitForTimeout(400)
const mobileLandingScroll = await scrollOf(mobile)
const mobileFrameScroll = await scrollOf(mobileFrame)
assert(mobileLandingScroll.scrollW <= mobileLandingScroll.clientW, 'Горизонтальная прокрутка лендинга на mobile')
assert(mobileFrameScroll.scrollW <= mobileFrameScroll.clientW && mobileFrameScroll.scrollH <= mobileFrameScroll.clientH,
  'Прокрутка iframe на mobile: ' + JSON.stringify(mobileFrameScroll))
say('=== Mobile 390x844 ===')
say('scroll лендинга=' + JSON.stringify(mobileLandingScroll) + ' iframe=' + JSON.stringify(mobileFrameScroll))

// ── 3. Standalone /demo/ ───────────────────────────────────────────────────
const standalone = track(await context.newPage())
await standalone.addInitScript(initAudio)
await standalone.goto(BASE + 'demo/', { waitUntil: 'networkidle' })
await standalone.waitForSelector('#surface')
await standalone.waitForTimeout(500)
say('=== Standalone /demo/ ===')
const note = await standalone.locator('.note').innerText()
assert(/Web Audio API/i.test(note), 'В заметке /demo/ нет Web Audio API')
let s0 = await audioOf(standalone)
assert.equal(s0.contexts, 0)
assert.equal(s0.osc, 0)
await standalone.locator('#surface').click()
await standalone.waitForTimeout(120)
await standalone.keyboard.press('ArrowRight')
await standalone.waitForTimeout(80)
let s1 = await audioOf(standalone)
assert.equal(s1.contexts, 1)
assert.equal(deltaOsc(s0, s1), 1)
assert.deepEqual(deltaFreqs(s0, s1), [660])
await standalone.keyboard.press('ArrowLeft')
await standalone.keyboard.press('Enter')
await standalone.waitForTimeout(100)
let s2 = await audioOf(standalone)
assert.equal(deltaOsc(s1, s2), 2)
assert.deepEqual(deltaFreqs(s1, s2), [660, 880])
await standalone.keyboard.press('Space')
await standalone.waitForTimeout(100)
let s3 = await audioOf(standalone)
assert.equal(deltaOsc(s2, s3), 1)
assert.deepEqual(deltaFreqs(s2, s3), [440])
await standalone.keyboard.press('Space')
await standalone.waitForTimeout(100)
let s4 = await audioOf(standalone)
assert.equal(deltaOsc(s3, s4), 1)
assert.deepEqual(deltaFreqs(s3, s4), [660])
await standalone.waitForTimeout(3200)
let s5 = await audioOf(standalone)
assert.equal(deltaOsc(s4, s5), 3)
assert.deepEqual(deltaFreqs(s4, s5), [330, 220, 165])
assert(await standalone.locator('#error').evaluate(e => e.hidden))
say('MenuMove×2, Start, Pause, Resume, GameOver: osc=' + s5.osc + ' freqs=' + JSON.stringify(s5.freqs))

// ── 4. Еда: фиксированный сид кладёт еду в (0,0), ведём змейку вверх и влево ──
const eat = track(await context.newPage())
await eat.addInitScript(initAudio)
await eat.goto(BASE + 'demo/', { waitUntil: 'networkidle' })
await eat.waitForSelector('#surface')
await eat.waitForTimeout(500)
await eat.locator('#surface').click()
await eat.keyboard.press('Enter')
await eat.waitForTimeout(30)
await eat.keyboard.press('ArrowUp')
await eat.waitForTimeout(1470)
await eat.keyboard.press('ArrowLeft')
await eat.waitForTimeout(2600)
const ea = await audioOf(eat)
assert.deepEqual(ea.freqs, [880, 880, 330, 220, 165])
say('=== Еда ===')
say('Start 880, Eat 880, GameOver 330/220/165: freqs=' + JSON.stringify(ea.freqs))

// ── 5. Деградация: AudioContext бросает исключение ──────────────────────────
const broken = track(await context.newPage())
await broken.addInitScript(() => {
  window.AudioContext = function () { throw new Error('AudioContext disabled for test') }
  window.webkitAudioContext = window.AudioContext
})
await broken.goto(BASE + 'demo/', { waitUntil: 'networkidle' })
await broken.waitForSelector('#surface')
await broken.locator('#surface').click()
await broken.keyboard.press('ArrowRight')
await broken.keyboard.press('ArrowLeft')
await broken.keyboard.press('Enter')
await broken.keyboard.press('Space')
await broken.waitForTimeout(300)
assert(await broken.locator('#error').evaluate(e => e.hidden), 'При сбое Web Audio показана ошибка')
const canvasDirty = await broken.evaluate(() => {
  const c = document.getElementById('back')
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
  let nonBlack = 0
  for (let i = 0; i < d.length; i += 400) if (d[i] > 0 || d[i + 1] > 0 || d[i + 2] > 0) nonBlack++
  return nonBlack
})
assert(canvasDirty > 0, 'Канвас пуст после старта при отключённом Web Audio')
say('=== Деградация ===')
say('AudioContext кидает исключение: игра работает, #error скрыт, канвас нарисован')

assert.deepEqual(errors, [], 'Ошибки консоли: ' + JSON.stringify(errors))
assert.deepEqual(badResponses, [], 'Ошибочные ответы сети: ' + JSON.stringify(badResponses))
say('=== Итог ===')
say('ошибок консоли: 0, сетевых ошибок: 0')
say('OK: звуковые события доходят до Web Audio; слышимая проверка — вручную.')

await browser.close()
