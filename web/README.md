# Веб-сборка BloodSnake (Wasm)

Тонкая обёртка BloodSnake для браузера поверх штатного `pkg/ui/web` из Blood 0.0.22.
Игровая логика (`state.blood`, `rules.blood`, `view.blood`, `runtime.blood`) и `sound.blood`
переиспользуются без изменений; `main.blood` и нативная сборка не затрагиваются.

## Что здесь лежит

- `frame.blood` — тонкие Wasm-экспорты `open_surface/close_surface/step_surface/edit_surface/read_surface_*`
  для `ui.web.Surface<bloodsnake.runtime.Msg>`. Старт всегда с фиксированным сидом
  `Runtime.new(123456789u64, 0u64)`; звук в вебе выключен — события `pending` забираются и
  выбрасываются в обёртке `on`, поэтому очередь не растёт, а FFI AudioToolbox не попадает в wasm.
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
4. Кэширует собранный wasm по хешу входов в `.blood/web/modules/` (хранятся последние 8 сборок).

Ожидаемый результат: `ok: built bloodsnake-web -> surface.wasm`, размер `docs/demo/surface.wasm`
около 787 КБ, импортов у wasm нет (0), экспорты — `memory`, `__wasm_call_ctors`, `blood_alloc`,
`blood_free`, `__blood_last_trap_ptr`, `open_surface`, `close_surface`, `step_surface`, `edit_surface`,
`read_surface_*`. Проверить импорты можно так:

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
