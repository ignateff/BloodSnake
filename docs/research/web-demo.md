# Веб-демо BloodSnake на GitHub Pages: исследование и план

Дата: 2026-12-24. Статус: исследование, код игры не менялся. Все эксперименты — во временных папках
`/private/var/folders/l6/6qdf37gn6n37gbk1grw4p6pr0000gn/T/opencode/web-probe/` (прототип) и
`.../blood-probe/blood-src` (исходники Blood `v0.0.22`, коммит `0d07ddc`). В репозиторий добавлен только этот файл.

Короткий вывод: **полный порт UI на `ui.web` реально сделать за ~1 день (5 небольших коммитов), и он уже
проверен прототипом в браузере**. Штатный хост `pkg/ui/web/js/host.js` в чистом виде игру не покажет
(нет отрисовки треугольников/штрихов канваса и не доставляет Enter/стрелки), поэтому нужен свой
`app.js` (~110 строк, использует штатные `window.js`/`render.js`/`abi.js` из `pkg/ui/web/js`).
Звук в первом демо (тикет #18) был отключён (AudioToolbox на wasm невозможен); в тикете #20 добавлен через
Web Audio API по событиям из wasm (см. §3 «Звук в вебе» и `docs/adr/0003-web-demo-ui-web.md`).

---

## 1. WASM-тулчейн на этом Mac

### Что было и что стало

- Было: `brew list --versions llvm` → `llvm 23.1.5_1 23.1.7_1`, `lld` не установлен,
  `which wasm-ld` пусто, в `/opt/homebrew/opt/llvm/bin` `wasm-ld` нет. Apple CLT (`/usr/bin/clang`)
  wasm32 не умеет — это прямо описано в `blood-src/docs/targets.md:45`.
- Установлено: **`brew install lld`** (быстро, ~1.9 MB бутылка lld + обновление llvm 23.1.7_1 →
  23.1.8; заняло секунды). Результат:
  - `/opt/homebrew/opt/lld/bin/wasm-ld` → симлинк на `lld`, `wasm-ld --version` → `Homebrew LLD 23.1.8`;
  - `/opt/homebrew/bin/wasm-ld` тоже появился на PATH;
  - `/opt/homebrew/opt/llvm/bin/clang` → `Homebrew clang version 23.1.8`.

### Что нужно Blood (по исходникам компилятора)

- `wasm-ld` ищется так (`blood-src/compiler/drive_core/toolchain/link_toolchain.blood:43-60, 66-86`):
  1. `BLOOD_WASM_LD`, если задан; 2. `wasm-ld-23` в PATH; 3. каталоги LLVM 23 keg:
  `/usr/lib/llvm-23/bin`, `/opt/homebrew/opt/lld@23/bin`, `/usr/local/opt/lld@23/bin`;
  4. `wasm-ld-22..16`; 5. `wasm-ld` в PATH; 6. keg-каталоги `/opt/homebrew/opt/lld/bin`,
  `/usr/local/opt/lld/bin` и др.
- Компилятор C для wasm (`link_toolchain.blood:196-234, 335-345`): `BLOOD_CC`, иначе для wasm на macOS
  перебираются `/usr/bin/clang-23`, `/usr/lib/llvm-23/bin/clang`, `/opt/homebrew/opt/llvm@23/bin/clang`,
  `/opt/homebrew/opt/llvm/bin/clang` и др.
- **Вывод: после `brew install lld` на этом Mac никакие env-переменные не нужны** — Blood сам находит
  Homebrew clang и wasm-ld в keg-каталогах. Проверено: сборка прошла даже с
  `env -i HOME=$HOME PATH="$HOME/.blood/bin"` (без `/opt/homebrew/bin` в PATH).
- Если хочется задать явно (например, на другой машине):
  `BLOOD_CC=/opt/homebrew/opt/llvm/bin/clang`, `BLOOD_WASM_LD=/opt/homebrew/opt/lld/bin/wasm-ld`
  (эти же значения советует сам компилятор в диаг-подсказке, `link_toolchain.blood:829`).
- Общая справка: `blood-src/docs/targets.md:19-20` (`wasm32-unknown` — `exe/cdylib/ir`, «Tested in CI
  (`ui-preview`); needs `wasm-ld`»), `docs/guide/ffi.md:52-58` (wasm32: один поток, `Tasks.width()==1`,
  SIMD128 включён, `ld_flags: --allow-undefined, --export-memory, -L<dir>`, иначе `BLOOD_WASM_LD`;
  экспорты `blood_alloc/blood_free`, `__wasm_call_ctors`).

### Проверка тулчейна

1. Минимальный файл (собран в `web-probe/hello.blood`):
   ```sh
   export PATH="$HOME/.blood/bin:$PATH"
   blood build . --cdylib --target wasm32-unknown-unknown -o hello.wasm
   # ok: built hello -> hello.wasm (2477 байт), imports: [], exports: memory, __wasm_call_ctors,
   # blood_alloc, blood_free, __blood_last_trap_ptr, add; add(2,3)=5 под Node 24
   ```
2. **Настоящий прототип BloodSnake** (в `web-probe/bsweb`): `state/rules/view/runtime/sound.blood` из
   репозитория + обёртка `frame.blood` + `std`, `pkg/verify`, `pkg/abi`, `pkg/ui`, `pkg/audio` из
   `blood-src` (v0.0.22) → `surface.wasm` **786 763 байт (280 467 байт gzip), 0 wasm-импортов**:
   ```sh
   export PATH="$HOME/.blood/bin:$PATH"
   export BLOOD_STD_STORE=0
   blood --db db load .
   blood --db db build bloodsnake-web --cdylib --target wasm32-unknown-unknown -o surface.wasm
   # ok: built bloodsnake-web -> surface.wasm
   ```
   Экспорты: `memory, __wasm_call_ctors, blood_alloc, blood_free, __blood_last_trap_ptr, open_surface,
   close_surface, step_surface, edit_surface, read_surface_{text,quads,tris,icons,runs,glyphs,strokes,images,clips,controls,names,surfaces}`.

---

## 2. `ui.web`: как устроен браузерный хост Blood 0.0.22

### Файлы

- `pkg/ui/web/surface.blood` (1092 стр.): Blood-сторона `ui.web.Surface<Msg>` — `Surface.open/open_with_capacity`
  (:142, :147), `Surface.wakeup` (:200 → `.Idle/.Now/.At{deadline_ns}`), `Surface.step` (:532) и
  `Surface.step_with` (:453, принимает `draw`/`on` + сырое событие `kind, mods, a, b, now_ns`),
  `Surface.edit_with` (:781), `write_header` (:608), `copy_*` (:1033-1090).
- `pkg/ui/web/js/`: `abi.js` (контракт: `ABI_VERSION=2`, `HEADER`, `STRIDE`, `EV` — `key:7`, `STRIDE.tri=64`,
  `STRIDE.stroke=64`, `QUAD_OVERLAY=4`, `QUAD_OVERLAY_BAND_MASK=0xff00`; `abi.js:5,32-42,82-95,200-204`),
  `window.js` (загрузчик wasm `openWindow`), `host.js` (готовый хост `start()`), `render.js` (WebGPU +
  Canvas2D квады и текст), `editor.js` (DOM-редактор), `trap.js`.
- `tools/ui-preview/`: `build.sh` (сборка произвольного `view.blood`), `frame.blood` (тонкие wasm-экспорты),
  `index.html`, `package.blood`; документация — `README.md:19-60`, `README.md:41-77`.
- `docs/guide/ui.md:1-14`: «iOS / Web: `ui.App<Msg>` via `ui.ios.Surface<Msg>` / `ui.web.Surface<Msg>`».

### Минимальная схема Blood + HTML/JS

1. **Blood**: значение `Model` + `draw`/`on` (сигнатуры как в `tools/ui-preview/README.md:21-27`:
   `pub fn draw(s: Model, mut v: ui.View<Msg>)`, `pub fn on(mut s: Model, move msg: Msg, move cmds: ui.Cmds<Msg>) -> ui.Cmds<Msg>`).
   Роутер `/step_surface` можно вызывать через `Surface.step_with(...)` без трейта `ui.App<Msg>`
   (`surface.blood:453`) или через `Surface.step<A: ui.App<Msg>>` (:532).
2. **Wasm-обёртка** `frame.blood` (`tools/ui-preview/frame.blood:1-137`): `State { model, surface }`,
   `std.hot.box_new/try_box_take/try_box_drop/box_put` и `@export`:
   `open_surface(width:f32,height:f32,reduced:bool)->u64`, `close_surface(handle)->bool`,
   `step_surface(handle, now_ns:u64, kind:u32, mods:u32, a:i32, b:i32, mut header:[u32])->u32`,
   `edit_surface(...)`, `read_surface_text/quads/tris/icons/runs/glyphs/strokes/images/clips/controls/names/surfaces`.
   Пакет должен объявить `ffi: Ffi { symbols: ["open_surface", "close_surface", "step_surface", "edit_surface", "read_surface_*"] }`
   и зависимости `ui` (`allow_ffi: true`) и `ui.web` (`tools/ui-preview/package.blood:1-8`).
   `tools/ui-preview/build.sh` собирает `preview` как `--cdylib --target wasm32-unknown-unknown -o surface.wasm`
   (строка 60) и копирует JS (`abi, trap, host, window, render, editor`) в выходной каталог (строка 66).
3. **HTML**: `#surface` с двумя `<canvas id="back">`, `<canvas id="labels">` и `<div id="access">`
   (`tools/ui-preview/index.html:50-54`), высота `data-height="480"` (хост читает её как `fixedHeight`,
   `host.js:826-828, 870`), подключение `<script type="module" src="host.js">` (`index.html:67`).
4. **JS**: `host.js:813` `start()` грузит `surface.wasm` и вызывает `renderer(back, …)` (`host.js:861-862`).
   `window.js:50-52` `openWindow(bytes,width,height,reduced)` проверяет, что у модуля **нет импортов**,
   вызывает `__wasm_call_ctors`, `open_surface`, сам растит буферы через `blood_alloc/blood_free`
   (`window.js:62-125`), отдаёт `step(now_ms, kind, mods, a, b)`, `edit(...)`, `close()` (`window.js:318-322`).
5. **Таймеры/кадры**: `host.js:966-1005` — после каждого шага: `wakeup.kind === 'now'` →
   `requestAnimationFrame`, `'at'` → `setTimeout(deadline - performance.now())`, `'idle'` — спит.
   Время передаётся как `performance.now()` в наносекундах (`window.js:23-29` `msToNs`).
   `Cmds.after` кладётся в `w.later` (`pkg/ui/step.blood:1561-1564`), дедлайн — `Scene.next_deadline_ns()`
   (см. `tools/ui-preview/README.md:43-47`). **`cmds.after` работает в браузере** — проверено прототипом
   (после Enter `wakeup = { kind: 'at', deadline: 190 }`, змейка движется по тикам).

### Клавиатура: главная ловушка штатного хоста

- `host.js:1172-1224` (keydown на `window`): доставляет в Blood только
  - `Escape` (код 27, строка 1214-1216) и
  - **одиночные символы** `e.key.length === 1` (строка 1217-1220: `e.key.codePointAt(0)` → `EV_KEY=7`).
  - `keyCode` (`host.js:304-308`) умеет Enter(13), Escape(27) и односимвольные клавиши, но Enter
    отправляется только из `semantics.onKeyDown` (`host.js:520-549`) для **сфокусированных HTML-кнопок
    в `#access`** (которые создаёт проекция доступности), а не из общего keydown.
  - Стрелки (`ArrowUp/Down/Left/Right`) и Enter при фокусе на `#surface` в Blood **не уходят**:
    в общем обработчике они попадают в ветку `else { syncKeyMode() }` (`host.js:1222-1223`), либо
    шлётся только нулевой sentinel `send(ev.key,0,0)` (сброс pointer-режима).
- Итог для BloodSnake: штатный хост доставляет `w`/`a`/`s`/`d` (и заглавные), ` ` (Space = 32), `Esc`;
  **Enter и стрелки — нет**. В прототипе это подтверждено в Playwright: после клика по `#surface` и
  `Enter` игра не стартовала (осталось меню); `d` в меню переключил пункт (через `v.key(Char 'd')`).
- В `runtime.blood:203-218` BloodSnake регистрирует `ui.KeyIn.Enter/Space/Escape/Left/Right/Up/Down` и
  `ui.KeyIn.Char` для `w/W/s/S/a/A/d/D`. Числовые коды хоста для `HostEvent.a` (`pkg/ui/window/core.blood:1253-1272`
  `mac_key`): Tab 9, Enter 13, Escape 27, Backspace 127, Space 32, **Up 63232 (0xF700), Down 63233,
  Left 63234, Right 63235**, остальное — код символа. В `window.js` фиксированного списка нет:
  `step_surface(..., kind=7, mods, a=code, b=0)` принимает любой код.
- Фокус: `host.js:1064-1073` сам ставит `#surface` `tabindex="-1"`, а по pointerdown делает
  `surface.focus({preventScroll:true})` (`host.js:1126-1129`); без `data-capture-scroll="true"` клавиши
  ловятся только когда цель события внутри `#surface`/`#access` (`host.js:1207-1212`).

### Рендер: вторая ловушка штатного хоста

- `render.js` рисует **только квады (`drawQuads2d`, :434) и текстовые прогоны (`labels`, :826)** —
  WebGPU-ветка (`renderer`, :518-675) или Canvas2D-фолбэк (:679-796). **Треугольники (`frame.tris`) и
  штрихи (`frame.strokes`) хост только читает из wasm (`window.js:130, 134, 260-264, 303-306`), но
  `render.js` их не рисует** (поиск по `tris`/`strokes` в `render.js` даёт только флаги клипов).
- BloodSnake рисует поле/сетку/CRT-полосы/стены/змейку/еду исключительно канвасами:
  `view.blood:47-54` (`c.tri_solid`), `:59-81` (`c.line`), `:332-338` (`v.canvas("field-base"…)`,
  `v.canvas("snake-band-${band}"…)`, `v.canvas("food"…)`), а текст меню/панели — через `v.text`.
- Проверено в Playwright со штатным `host.js`: меню и оверлеи рисуются (квады+текст), а в игре
  `#back` пуст (0 непрозрачных пикселей) — поле, сетка, змейка и еда **невидимы**, играть нельзя.
  Скриншоты: `web-probe/stock-playing.png`, `web-probe/custom-playing.png`.
- Как это решается в самом Blood: `site/Ui.tsx:34-150` (`createInkPainter`/`drawInk`) рисует
  `frame.strokes` на Canvas2D, беря цвета из half4-ink (линейный premultiplied sRGB: `decodeHalf` из
  `render.js:25-32`). Формат: `StrokeInst` — `pkg/ui/gpu/abi.blood:419-433` (ctrl float4, end_w float4
  [p2.x,p2.y,halfwidth,arc], arc f16x4, ink f16x4, meta u32x4 [clip|0xFFFFFFFF, flags, cap/dash, kind]);
  `TriInst` — `abi.blood:561-571` (a,b,c float2; ink_a/b/c f16x4; meta [clip, flags, 0, 0]). В кадре
  BloodSnake: меню — 6 квадов (3 фоновых base + 3 оверлейных с `flags=256`, т.е. band=1), 14 текстовых
  прогонов, 10 треугольников, 133 штриха; игра — 3 квада, 7 прогонов, 24 треугольника, 133 штриха.
- `editor.js` нужен только для текстовых полей; BloodSnake его не использует (`controls=0`).

### Масштаб 640×480

- Штатный `host.js` делает окно **резиновым**: `resize()` (`host.js:1026-1047`) читает
  `surface.clientWidth/clientHeight` (или `data-height`), `devicePixelRatio` (кап 3) и шлёт `EV_RESIZE`
  с логическими px — Blood перекладывает UI под ширину контейнера. Для BloodSnake с фиксированным полем
  576×384 и `WINDOW_W/H = 640/480` (`view.blood:7-8`) это значит: в штатном хосте `#surface` надо держать
  ровно 640×480 CSS-px (иначе вёрстка «поедет»/обрезка). В своём `app.js` прототипа логический размер
  жёстко 640×480, а canvas растягивается CSS (`width:100%` + `aspect-ratio`), т.к. указатель игре не нужен.
- Шрифты: `FACE_MONO` рендерится Canvas-шрифтом `ui-monospace,SFMono-Regular,Menlo,monospace`
  (`render.js:11-18`), т.е. текст выглядит как системный monospace, а не пиксельный шрифт — на скриншоте
  прототипа выглядит близко к нативному `docs/screenshot-game.png`.

### Готовые примеры/шаблоны в `blood-src`

- `tools/ui-preview` — единственный «полный» шаблон произвольного `ui.App` с `host.js` (для форм/переключателей;
  текст, квады, HTML-кнопки, a11y, поля ввода).
- `site/` — не шаблон на `host.js`, а собственный React/TS хост (`site/Ui.tsx`) для `Beat.blood`:
  импортирует `openWindow` из `pkg/ui/web/js/window.js`, `semantics` из `host.js`, `drawQuads2d/labels/decodeHalf`
  из `render.js` и сам рисует `frame.strokes` (`site/Ui.tsx:4-9, 34-150`), плюс отдельная сборка wasm по
  инструкции `site/README.md:82-140` (включая аудио `pkg/audio/sfx` и экспорты `beat_voice_frames`,
  `render_beat_voice`). Это ближайший референс для нашего `app.js`.
- `docs/guide/ui.md`/`pkg/ui/README.md` других браузерных шаблонов не упоминают.

---

## 3. Переиспользование для BloodSnake: что подходит, что менять

### Совместимость

- **`view.blood` подходит без изменений.** Он уже generic по `Msg`: `pub fn draw<Msg>(s: GameState, mut v: ui.View<Msg>, move escape: Option<Msg>)`
  (`view.blood:218-226`), рисует только чтением состояния, использует `v.canvas`/`v.text`/`v.key(Escape)`.
- **`runtime.blood` подходит без изменений.** `runtime.draw(rt, mut v)` (`runtime.blood:203-219`) регистрирует
  `v.key(...)` и вызывает `view.draw(rt.game, mut v, Option.None)`; `runtime.on` (`:223-257`) — чистая
  обработка `Msg` + `cmds.after(...)` для тика (`schedule`, `:190-194`). `std.time.millis(ms)` — просто
  длительность, работает на wasm; `std.rand.seeded(seed)` работает на wasm (проверено сборкой и запуском).
- **`state.blood`/`rules.blood`** — чистые, вообще без платформенных зависимостей (`state.blood:1-4`).
- **`sound.blood`** — на wasm не нужен: `AudioToolbox`/`CoreFoundation` (`sound.blood:41-80`, `package.blood`
  ffi `macos: Link { frameworks: ["AudioToolbox","CoreFoundation"] }`) в wasm не линкуются. В прототипе
  `sound.blood` включён в пакет только потому, что `Runtime` хранит поле `bank: sound.Bank` и `runtime.on`
  зовёт чистую `sound.tick_events`; при этом **`main`-путь звука (`Bank.load_temp` → `AudioOut.Live`) не
  достижим из экспортов, и линкер выбросил все FFI-вызовы: 0 импортов**. `on`-обёртка в прототипе просто не
  играет `pending`; события копятся в `rt.pending` (для демо можно в обёртке вызывать
  `bloodsnake.runtime.take_pending(mut s)` и выбрасывать, чтобы вектор не рос).
- **`main.blood` не подходит** (это desktop-точка входа с `ui.run` и `provide { ui.WindowHost, AudioOut.Live,
  AudioToolbox }`, `main.blood:37-50`); нужен отдельный тонкий `web/frame.blood` (см. ниже).
- Ограничение проекта: README говорит «окно 640×480 … целиком на Blood и официальном `pkg/ui`»
  (`README.md:24`), AGENTS.md — «UI: нативное окно через `pkg/ui` и `ui.run`» (`AGENTS.md:17`). Порт на
  `ui.web` **сохраняет принцип «вся логика и UI на Blood»** (меняется только хост-адаптер окна), но
  формально добавляет вторую точку входа; стоит согласовать с владельцем (или оформить ADR).

### Что добавлено в прототипе (минимальный дифф)

1. `package.blood` веб-пакета: `deps: ui (allow_ffi:true), ui.web, audio, audio.sfx`; `caps: [.Fs]` (нужен
   `pkg/audio`); `ffi.symbols` с `open_surface…read_surface_*` + старые AudioToolbox-символы; `batches`.
   Workspace-пакет с `std, pkg/verify, pkg/abi, pkg/ui(+подпакеты), pkg/ui/web, pkg/audio(+sfx), pkg/bloodsnake-web`
   (как `tools/ui-preview/build.sh:29`).
2. `frame.blood` (149 строк) — копия `tools/ui-preview/frame.blood` с тремя правками:
   ```blood
   namespace bloodsnake.web
   struct State {
       model: bloodsnake.runtime.Runtime
       surface: ui.web.Surface<bloodsnake.runtime.Msg>
   }
   fn draw(s: bloodsnake.runtime.Runtime, mut v: ui.View<bloodsnake.runtime.Msg>) { bloodsnake.runtime.draw(s, mut v) }
   fn on(mut s: bloodsnake.runtime.Runtime, move msg: bloodsnake.runtime.Msg, move cmds: ui.Cmds<bloodsnake.runtime.Msg>) -> ui.Cmds<bloodsnake.runtime.Msg> {
       bloodsnake.runtime.on(mut s, move msg, move cmds)
   }
   // в open_surface: model: bloodsnake.runtime.Runtime.new(123456789u64, 0u64)  // сид можно передать аргументом/взять из JS
   ```
   Остальные экспорты — без изменений.
3. **Свой `app.js` (~110 строк)** вместо `host.js`: `openWindow` из `window.js`; отрисовка
   `квады base → tris → strokes → квады overlay (flags с band>0 или QUAD_OVERLAY) → текст labels`;
   порядок «сначала tris (чёрный фон поля + стены), потом strokes (CRT-полосы + сетка)» — важно:
   если наоборот, чёрный треугольник фона перекрывает сетку (проверено). Только осевые штрихи и
   треугольники с `clip == NO_CLIP`, `flags & QUAD_OVERLAY == 0`; цвет из линейного premultiplied sRGB
   half4 через `decodeHalf` (как `site/Ui.tsx:47-140`). Клавиатура: `keydown` на `window` с таблицей
   `Enter:13, Escape:27, ArrowUp/Down/Left/Right: 0xF700..0xF703` + односимвольные `e.key.codePointAt(0)`
   → `step(now, EV.key=7, mods, code)`; `preventDefault()` для стрелок/Space; `#surface tabindex="0"`,
   фокус по клику; при `frame.quit` — перезапуск (`ui.close()` → новый `openWindow`, т.к. `open_surface`
   создаёт свежий `Runtime`); `wakeup now` → `requestAnimationFrame`, `at` → `setTimeout`.
   В `app.js` прототипа `host.js` не используется вообще (только `window.js`, `render.js`, `abi.js`).
4. `index.html`: `#surface` 640×480 с двумя canvas; при желании — страница-лендинг вокруг.

### Проверка прототипа в реальном браузере (Playwright)

Поднят `python3 -m http.server 8765` в `web-probe/bsweb/out`, открыто в Chromium (Playwright MCP):
меню с сеткой и пунктами START/QUIT → клик по `#surface` → `Enter` → игровое поле с сеткой, стенами,
змейкой и едой → `ArrowUp`, `a` (повороты) → `Space` (PAUSED с оверлеем) → `Space` (продолжение) →
`Escape` (меню). Скриншоты: `web-probe/custom-menu.png`, `custom-playing.png`, `custom-paused.png`.
Ошибок в консоли нет (кроме 404 `favicon.ico` и `ui.wgsl`, который грузит только WebGPU-ветка `host.js`).
Node-прогон `web-probe/bsweb/out/drive.mjs` через штатный `openWindow` подтверждает кадры и таймер:
t=0 — 6 квадов/14 текстов/10 tris/133 strokes, `idle`; Enter — 3/7/24/133, `wakeup {kind:'at', deadline:190}`.

### Звук в вебе

- Вариант 1: **без звука**, 0 работы. `runtime` уже звуконезависим (только `pending`). Так было в первой
  версии демо (тикет #18), но не в актуальном состоянии.
- Вариант 2 (реализован в тикете #20): экспорт `drain_sound_events(handle) -> u32` — битовая маска
  накопленных событий (`take_pending` → коды `sound.Event` 0..7, очередь очищается) и в `docs/demo/app.js`
  синтез коротких square-бипов через Web Audio API (`AudioContext` после первого клика/клавиши, те же тоны,
  что в `sound.blood`). Не требует `pkg/audio` в wasm и не трогает игровую логику.
- Вариант 3 (ещё дороже): синтез PCM на Blood через `pkg/audio.sfx` как в `site/BeatSound.blood` +
  `site/README.md:82-140`; для «не сильно заморачиваясь» избыточно.

---

## 4. Более лёгкие альтернативы

| Вариант | Что делаем | Оценка | Плюсы/минусы |
| --- | --- | --- | --- |
| **A. `ui.web` + свой `app.js` (рекомендуется)** | `frame.blood` + сборка wasm + `app.js` (~110 строк) + лендинг | **~1 день, 5 коммитов**; прототип уже работает | Вся игра и UI остаются на Blood; `view/runtime/state/rules` без изменений; ноль зависимостей и сборки JS; минус — свой мини-хост (штрихи/треугольники/клавиши), нужно поддерживать при обновлении Blood |
| B. Штатный `host.js`/`ui-preview` без своего JS | только `frame.blood` + `host.js` | ~2 ч, но **неиграбельно**: нет поля/змейки (tris/strokes не рисуются) и нет Enter/стрелок | Не годится; переписывать `view.blood` на квады вместо канвасов — ломает нативный вид и лимиты, хуже |
| C. Только `rules/state` в wasm + свой canvas-рендер на JS | экспорты `init/turn/tick/pause/…`, в JS заново рисуем 640×480 CGA-поле, меню, оверлеи, ввод | ~2–3 дня | Нарушает «UI на Blood» (дублируем `view.blood` и его тесты, риск расхождения); выигрыша по времени нет |
| D. Запуск нативного Mach-O в браузере | — | невозможно | wasm не запускает Mach-O/AudioToolbox; только пересборка |
| Другие готовые шаблоны Blood | `tools/ui-preview` (только формы/квады/текст), `site/Ui.tsx` (кастомный TS-хост для Beat) | — | Готового шаблона «игра с канвасом» нет; `site/Ui.tsx` — референс отрисовки `frame.strokes` |

---

## 5. GitHub Pages для `ignateff/BloodSnake`

### Состояние репозитория (проверено `gh`, только чтение)

- `gh api repos/ignateff/BloodSnake` → `"private": false, "visibility": "public", "default_branch": "main",
  "has_pages": false, "permissions": {"admin": true, "maintain": true, "push": true, …}`.
- `gh api repos/ignateff/BloodSnake/pages` → **404 Not Found** — Pages ещё не включён.
- `gh api repos/ignateff/BloodSnake/actions/permissions` → `{"enabled": true, "allowed_actions": "all"}`.
- `gh auth status` → аккаунт `ignateff`, token scopes: `admin:public_key, delete:packages, gist, read:org,
  read:packages, repo`. **Нет scope `workflow`** — коммит с `.github/workflows/*.yml` через текущий
  `git push`/`gh` может быть отклонён GitHub; для workflow нужно `gh auth refresh -s workflow` (или добавить
  файл через веб-интерфейс). Ещё довод в пользу публикации из ветки без Actions.
- Защиты ветки `main` нет (`branches` → `protected: false`). В репозитории нет `.github/`; `.gitignore`
  игнорирует только `.blood/` и `build/`; `docs/` уже существует (скриншоты, adr, agents, archive).

### Варианты публикации (по докам GitHub)

1. **Deploy from a branch: `main` / `/docs` (рекомендуется, минимум усилий).** Официальная инструкция:
   Settings → Pages → Build and deployment → Source: «Deploy from a branch», выбрать ветку и папку `/docs`
   (https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).
   «If you do not need any control over the build process for your site, we recommend that you publish your
   site when changes are pushed to a specific branch… source folder can be `/` or `/docs`».
   Включить можно и API: `gh api -X POST repos/ignateff/BloodSnake/pages -f 'source[branch]=main' -f 'source[path]=/docs'`
   (или через UI; нам это делать не поручали — только рекомендация).
   Статику кладём в `docs/`: `docs/index.html` (описание + игра + скриншоты `docs/screenshot-*.png`),
   `docs/demo/surface.wasm`, `docs/demo/app.js`, `docs/demo/abi.js|window.js|render.js|trap.js`, пустой
   `docs/.nojekyll` (чтобы Jekyll не трогал файлы; про `.nojekyll`/ветку `gh-pages` см. ту же доку).
   Все пути в HTML/JS — **относительные** (`demo/surface.wasm`, `demo/app.js`), т.к. проект живёт в
   подкаталоге `/BloodSnake/`.
2. `gh-pages` branch — то же самое, но отдельная ветка и лишние движения; не нужен.
3. Actions workflow (`actions/configure-pages@v5` + `actions/upload-pages-artifact@v4` +
   `actions/deploy-pages@v4`, permissions `pages: write`, `id-token: write`, environment `github-pages`;
   https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages) —
   полезен, если хочется пересобирать wasm в CI (нужен Blood 0.0.22 + lld на Linux-раннере), но требует
   scope `workflow` и больше работы. Для демо не обязателен.

### URL и лимиты

- Project site: **https://ignateff.github.io/BloodSnake/** (формат `http(s)://<owner>.github.io/<repositoryname>`,
  https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages, таблица «Project sites»).
- Лимиты (https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits): сайт ≤ 1 GB,
  деплой ≤ 10 мин, soft-лимит 100 GB/мес трафика, soft-лимит 10 сборок/час (не действует для custom Actions).
  Наш сайт ~1.2 MB (wasm 787 KB + JS 132 KB + скриншоты), в лимиты укладывается с запасом.

---

## 6. Пошаговый минимальный план (тикеты/коммиты)

Оценка суммарно: **~6–9 часов чистой работы (1 рабочий день), 5 коммитов**. Риск низкий/средний.

1. **Веб-сборка BloodSnake (`web/` или `tools/web/`).**
   - `web/frame.blood` (копия `tools/ui-preview/frame.blood` с `State { model: bloodsnake.runtime.Runtime; … }`,
     `Runtime.new(seed, 0)` в `open_surface`, обёртки `draw/on`; в `on` можно сразу забирать и выбрасывать
     `take_pending`).
   - `web/package.blood` + `tools/web/build.sh` (адаптированный `tools/ui-preview/build.sh`: workspace из
     `std, pkg/verify, pkg/abi, pkg/ui…, pkg/ui/web, pkg/audio, pkg/audio/sfx, pkg/bloodsnake-web`; сборка
     `blood --db db build … --cdylib --target wasm32-unknown-unknown -o surface.wasm`; вывод в `docs/demo/`
     или `build/web/`). Требования к машине сборки: Blood 0.0.22 + `brew install lld` (или `BLOOD_CC`/`BLOOD_WASM_LD`).
   - Критерий: `surface.wasm` собирается, 0 импортов, размер ~790 KB.
2. **Свой браузерный хост `docs/demo/app.js` + `index.html`-каркас.**
   - Взять прототип `web-probe/bsweb/out/app.js` (110 строк) и `index2.html`; включить отрисовку
     `tris → strokes` (осевые штрихи, треугольники без overlay/clip), порядок `base-квады → tris → strokes →
     overlay-квады → labels`; клавиатура с Enter/стрелками/`0xF700..0xF703`; `#surface tabindex="0"` и фокус
     по клику; перезапуск при `quit`; `wakeup now/at` через rAF/`setTimeout`; CSS-масштабирование
     (canvas 640×480, `width:100%`, `aspect-ratio: 4/3`), подсказка «кликните по игре» и, при желании,
     экранные кнопки-стрелки/Enter/Space для тача (шлют те же коды в `send`).
   - Критерий: в браузере воспроизводятся меню → игра → повороты (WASD и стрелки) → пауза → Game Over →
     рестарт → Esc; картинка совпадает с `docs/screenshot-menu.png`/`screenshot-game.png`/`screenshot-paused.png`.
3. **Лендинг `docs/index.html` (и `docs/.nojekyll`).** Краткое описание проекта (по-русски и/или
   по-английски), скриншоты из `docs/`, блок «Играть» с iframe/встроенным демо (или ссылкой на `demo/`),
   таблица управления (WASD/стрелки, Enter, Space, Esc), ссылки на Releases и README, примечание «демо без
   звука; оригинал — нативное приложение на Blood 0.0.22». Пути только относительные.
   Критерий: `python3 -m http.server` из `docs/` открывает страницу и игру по `/demo/…`.
4. **Локальная проверка (Playwright).** Скрипт/чек-лист: открыть `http://127.0.0.1:PORT/`, дождаться
   «BLOODSNAKE», кликнуть canvas, `Enter`, проверить непустые пиксели поля/змейки (или скриншот), `d`,
   `Space` (PAUSED), `Escape`; проверить консоль без ошибок и что нет запросов вне относительных путей;
   проверить `file://` не требуется (ES-модули и wasm грузятся по HTTP/HTTPS). Для тача — эмуляция
   мобильного вьюпорта (canvas масштабируется, кнопки работают).
5. **Публикация.** Влить в `main`; включить Pages: Settings → Pages → Source «Deploy from a branch»:
   `main` / `/docs` (или `gh api -X POST … source[branch]=main source[path]=/docs`); подождать workflow
   Pages; проверить `https://ignateff.github.io/BloodSnake/` и `/BloodSnake/demo/`; добавить ссылку на демо
   в README (бейдж/раздел «Играть в браузере»).

### Что можно проверить локально

- Сборка wasm и Node-прогон `drive.mjs` (без браузера: кадры, `wakeup`, реакция на коды клавиш).
- `python3 -m http.server` из `docs/` + Playwright (MCP или локальный) — скриншоты и пиксельные проверки,
  консоль, сетевые запросы.
- Нативный `blood check/lint/test/build` не затрагиваются (новый код — отдельный пакет/скрипты; если
  `web/frame.blood` кладётся в отдельную папку, корневой `blood check` его не увидит; стоит решить, включать
  ли веб-сборку в корневой workspace — проще держать отдельно, как `tools/ui-preview`).

### Риски и как снижать

- **Свой `app.js` вместо штатного `host.js`.** Штатный хост не рисует tris/strokes и не шлёт Enter/стрелки
  (подтверждено). Риск: при обновлении Blood 0.0.22 → новее может измениться ABI (`ABI_VERSION`,
  форматы `TriInst/StrokeInst`); у нас версия закреплена (`toolchain: "0.0.22"`), а `abi.js`/`render.js`
  копируются из того же тега. Зафиксировать в комментариях и в `build.sh` источник (тег `v0.0.22`).
- **Клавиатура/фокус.** На странице с лендингом keydown на `window` может перехватывать клавиши, когда
  фокус вне игры; в прототипе слушатель ставится на `window` и активен только пока страница с игрой
  (отдельный `demo/index.html` или проверка `document.activeElement`/`closest('#surface')`). Не забыть
  `preventDefault` для стрелок/Space (скролл страницы) и `e.repeat` (повтор не слать).
- **Мобильные устройства.** Клавиатуры нет; без экранных кнопок игра недоступна. Добавить 5 HTML-кнопок
  (←↑↓→, Enter, Space, Esc), отправляющих те же коды, — ~30 строк.
- **Звук.** В первой версии демо отсутствовал; в тикете #20 добавлен Web Audio API (вариант 2 в §3):
  текст на странице обновлён, Playwright проверяет доставку событий до осцилляторов, слышимая проверка —
  вручную.
- **Права GitHub.** Текущий токен без `workflow` scope → не добавлять `.github/workflows` без
  `gh auth refresh -s workflow`; публикация из ветки `/docs` прав не требует (нужен только admin, он есть).
- **Jekyll.** Добавить `docs/.nojekyll`; иначе Jekyll всё равно скопирует статику, но `.nojekyll` исключает
  сюрпризы (например, файлы с `_`).
- **Лицензия/атрибуция.** JS-файлы `pkg/ui/web/js/*` — из Blood (MIT, `blood-src/LICENSE`); положить рядом
  `docs/demo/LICENSE.blood.txt` или строку атрибуции на лендинге.

### Рекомендация

Делать **вариант A**: `ui.web`-сборка (`frame.blood` + `build.sh`) + свой ~110-строчный `app.js` (по
проверенному прототипу из `web-probe/bsweb/out/`) + лендинг в `docs/` + Pages из `main /docs`, без CI
(звук на Web Audio добавлен отдельно в тикете #20). Это ~1 день, сохраняет «всё на Blood», не трогает
игровую логику и вид, а прототип уже подтвердил работоспособность в Chromium. Вариант C (переписывать
рендер на JS) и вариант B (штатный `host.js`) не рекомендуются: первый дороже и дублирует Blood-код,
второй неиграбелен без переписывания `view.blood`.

---

## Приложение: ключевые куски прототипа

Прототип целиком: `.../opencode/web-probe/bsweb/` (`pkg/bloodsnake-web/frame.blood`,
`pkg/bloodsnake-web/package.blood`, `workspace.blood`, `out/app.js`, `out/index2.html`, `out/surface.wasm`,
`out/drive.mjs`, `out/dump*.mjs`; скриншоты — `.../opencode/web-probe/custom-*.png`, `stock-*.png`).

`out/app.js` (сокращённо, 110 строк; полный — в прототипе):
- `linToSrgb`/`cssFromPremul` — цвет из half4 (premultiplied linear sRGB), как `site/Ui.tsx:47-140`;
- `drawTris` — треугольники: `a=(0,4), b=(8,12), c=(16,20)`, `ink_a=(24..31)`, `meta=(48..63)`,
  пропуск `clip !== NO_CLIP` и `flags & QUAD_OVERLAY`;
- `drawStrokes` — только осевые (`|y1-y0|<=0.001` → `fillRect(min(x0,x1), cy-hw, |x1-x0|, 2*hw)`,
  `|x1-x0|<=0.001` → `fillRect(cx-hw, min(y0,y1), 2*hw, |y1-y0|)`), `ink` на смещении 40, `meta` 48..63;
- `splitQuads` — делит квады на base и overlay (`flags & QUAD_OVERLAY` или `((flags & 0xff00)>>>8) > 0`);
- `paint(frame)`: очистить `#back` → `drawQuads2d(ctx, base, 640, 480, SCALE, 'all', false)` →
  `drawTris` → `drawStrokes` → `drawQuads2d(ctx, over, …, false)` → `labels(inkCtx, frame.runs, 640, 480, SCALE, 'all', true)`;
- `send(kind, mods, a, b, now=performance.now())`: `ui.step(...)`, `paint`, планирование rAF/`setTimeout` по
  `frame.wakeup`, при `frame.quit` — `ui.close()` и через 250 мс новый `openWindow(bytes, 640, 480, reduced)`;
- `HOST_KEYS = { Enter: 13, Escape: 27, Backspace: 127, Tab: 9, ArrowUp: 0xF700, ArrowDown: 0xF701, ArrowLeft: 0xF702, ArrowRight: 0xF703 }`;
  keydown: односимвольные → `codePointAt(0)`, именованные → таблица; `send(EV.key, shift?2:0, code)`;
- `#surface` `tabindex="0"`, `pointerdown` → `surface.focus({preventScroll:true})`, `blur` → `send(EV.blur)`.
