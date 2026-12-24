# Веб-сборка BloodSnake (Wasm)

Тонкая обёртка BloodSnake для браузера поверх штатного `pkg/ui/web` из Blood 0.0.22.
Игровая логика (`state.blood`, `rules.blood`, `view.blood`, `runtime.blood`) и `sound.blood`
переиспользуются без изменений; `main.blood` и нативная сборка не затрагиваются.
Звук в вебе синтезируется в `docs/demo/app.js` через Web Audio API по событиям из `drain_sound_events`.

## Что здесь лежит

- `frame.blood` — тонкие Wasm-экспорты `open_surface/close_surface/step_surface/edit_surface/read_surface_*`
  для `ui.web.Surface<bloodsnake.runtime.Msg>` и `drain_sound_events(handle) -> u32`. Старт всегда с
  фиксированным сидом `Runtime.new(123456789u64, 0u64)`; звуковые события копятся в `Runtime.pending`
  (в `on` больше не выбрасываются), `drain_sound_events` отдаёт их битовую маску (бит `i` = `sound.Event` i:
  Eat=0, LevelUp=1, GameOver=2, Win=3, MenuMove=4, Start=5, Pause=6, Resume=7) и очищает очередь. FFI
  AudioToolbox в wasm не попадает — JS синтезирует те же тоны через Web Audio API.
- `package.blood` — манифест веб-пакета `bloodsnake-web` (зависимости `ui`, `ui.web`, `audio` из
  Blood 0.0.22; только FFI-символы, без macOS-фреймворков).
- `package.lock` — зафиксированные зависимости веб-пакета (те же коммиты/хеши, что у корневого `package.lock`).
- `build.sh` — сборка из корня репозитория.

## Требования

- **Blood 0.0.22**: `export PATH="$HOME/.blood/bin:$PATH"`.
- **`wasm-ld`**: на macOS ставится Homebrew: `brew install lld` (Blood 0.0.22 сам находит
  Homebrew `clang` и `wasm-ld`). Если нужен явный путь, задайте
  `BLOOD_CC=/opt/homebrew/opt/llvm/bin/clang` и `BLOOD_WASM_LD=/opt/homebrew/opt/lld/bin/wasm-ld`.
- На чистой машине при первой сборке нужна сеть: `build.sh` выкачает `ui`, `ui.web`, `audio` и их
  транзитивные пакеты по `web/package.lock` в `.blood/web/.blood/pkgs` (кэш внутри `.blood/`,
  он в `.gitignore`).

## Команда сборки

Из корня репозитория:

```sh
export PATH="$HOME/.blood/bin:$PATH"
web/build.sh
```

Скрипт:

1. Собирает во временном (игнорируемом git) пакете `.blood/web/`: копирует туда `state/rules/view/runtime/sound.blood`
   и `web/{frame,package}.blood` + `web/package.lock`.
2. Запускает `blood --db db load .` и
   `blood --db db build bloodsnake-web --cdylib --target wasm32-unknown-unknown -o surface.wasm`.
3. Кладёт результат в `docs/demo/surface.wasm` и копирует туда штатные JS-модули `pkg/ui/web/js`
   (`abi.js`, `trap.js`, `window.js`, `render.js`; `host.js` и `editor.js` не нужны).
   Затем в скопированный `docs/demo/window.js` добавляется метод `soundEvents()` у возвращаемого
   объекта окна — он вызывает wasm-экспорт `drain_sound_events(handle)`. Это единственная локальная
   правка штатного JS; если якорь `edit(now, ...)` в `window.js` не найден, сборка падает.
4. Кэширует собранный wasm по хешу входов в `.blood/web/modules/` (хранятся последние 8 сборок).

Ожидаемый результат: `ok: built bloodsnake-web -> surface.wasm`, размер `docs/demo/surface.wasm`
около 787 КБ, импортов у wasm нет (0), экспорты — `memory`, `__wasm_call_ctors`, `blood_alloc`,
`blood_free`, `__blood_last_trap_ptr`, `open_surface`, `close_surface`, `step_surface`, `edit_surface`,
`drain_sound_events`, `read_surface_*`. Проверить импорты можно так:

```sh
node -e 'const fs=require("fs");WebAssembly.compile(fs.readFileSync("docs/demo/surface.wasm")).then(m=>console.log(WebAssembly.Module.imports(m)))'
```

## Проверки проекта

Веб-сборка не меняет нативные проверки — перед коммитом они должны быть зелёными:

```sh
export PATH="$HOME/.blood/bin:$PATH"
blood check
blood lint
blood test
blood build -o build/bloodsnake
```

Подробности исследования и план браузерного хоста — в `docs/research/web-demo.md`.

## Проверка звука в Chromium (Playwright)

Нужны Node.js, Playwright с Chromium и запущенный локальный сервер `docs/`:

```sh
cd docs && python3 -m http.server 8000    # в отдельном терминале
BASE_URL=http://127.0.0.1:8000/ node web/check-sound.mjs
```

Скрипт проверяет: до жеста `AudioContext` не создан; после клика/клавиши запускаются
квадратные осцилляторы на MenuMove, Start, Pause, Resume, Eat и GameOver нужных частот;
лендинг и iframe без прокрутки на десктопе и мобильном вьюпорте; при исключении в
`AudioContext` игра работает без ошибок консоли и падений. Результаты и скриншот проверки —
`docs/research/web-sound-check.txt` и `docs/research/web-sound-check.png`. Слышимая проверка
бипов требует ручного прослушивания в браузере с аудиоустройством.

## Проверка lightbox скриншотов в Chromium (Playwright)

Нужны Node.js, Playwright с Chromium и запущенный локальный сервер `docs/` (как выше):

```sh
cd docs && python3 -m http.server 8000    # в отдельном терминале
BASE_URL=http://127.0.0.1:8000/ node web/check-lightbox.mjs
```

Скрипт проверяет на десктопе 1280×900 и мобильном 390×844: клик по каждому скриншоту
открывает модальное окно с крупным изображением, подписью и счётчиком (без новой вкладки),
изображение вписано во вьюпорт (`object-fit: contain`), кнопки не меньше 40×40 px,
прокрутка страницы заблокирована, вёрстка не прыгает; закрытие крестиком, фоном и `Esc`
возвращает фокус на ссылку; `ArrowLeft`/`ArrowRight` и кнопки `‹ ›` переключают по кругу;
`Tab`/`Shift+Tab` не выходят из модалки; без JS ссылки ведут на файл изображения; игра в
iframe работает после модалки и без прокрутки; ошибок консоли, 404 и внешних запросов нет.
Результаты — `docs/research/web-lightbox-check.txt`, скриншоты с открытой модалкой —
`docs/research/web-lightbox-desktop.png` и `docs/research/web-lightbox-mobile.png` (задать
путями в `CHECK_SHOT_DESKTOP`/`CHECK_SHOT_MOBILE`, полные скриншоты лендинга — в
`CHECK_LANDING_DESKTOP`/`CHECK_LANDING_MOBILE`).
