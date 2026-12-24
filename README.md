# BloodSnake

Классическая «Змейка» на языке [Blood](https://github.com/anomalyco/blood) 0.0.22 для macOS Apple Silicon.

> **Статус: игра готова (тикеты #1–#7), веб-демо со звуком готово (тикеты #14–#17, #19–#20).** Нативное окно 640×480 «BloodSnake»: меню START/QUIT, поле 24×16, пауза, Game Over, победа, рекорд сеанса, CRT-полосы и короткие ретро-бипы.

![BloodSnake — игровой экран](docs/screenshot-game.png)

## Играть в браузере

**[Играть в браузере → https://ignateff.github.io/BloodSnake/](https://ignateff.github.io/BloodSnake/)**

Демо-страница с описанием проекта и встроенной игрой — без установки, прямо в браузере. Веб-демо работает **со звуком** (короткие ретро-бипы через Web Audio API, включаются после первого клика или клавиши) и только с **клавиатуры**: тач-управления нет, на телефоне без физической клавиатуры играть не получится. Нативная версия — в [GitHub Releases](https://github.com/ignateff/BloodSnake/releases/latest).

Сайт — статика в `docs/` (`docs/index.html` — лендинг, `docs/demo/` — игра), публикуется через GitHub Pages из ветки `main`, папка `/docs`, без Actions workflow. Если ссылка ещё не открывается, публикация Pages ещё не включена.

## Скачать готовый бинарник

Готовые сборки для macOS Apple Silicon лежат в [GitHub Releases](https://github.com/ignateff/BloodSnake/releases/latest) (`BloodSnake-v0.1.0-macos-arm64.zip` и `bloodsnake-macos-arm64`); компилятор Blood и исходники для запуска не нужны.

```sh
curl -fsSLO https://github.com/ignateff/BloodSnake/releases/download/v0.1.0/BloodSnake-v0.1.0-macos-arm64.zip
unzip -q BloodSnake-v0.1.0-macos-arm64.zip
xattr -dr com.apple.quarantine bloodsnake 2>/dev/null || true
./bloodsnake/bloodsnake
```

Бинарник подписан ad-hoc и не нотаризован Apple: при первом запуске из браузера Gatekeeper может предупредить о неизвестном разработчике — нажми «Открыть» правым кликом или выполни `xattr`-команду выше. Нужна macOS 15+ на Apple Silicon (arm64); контрольные суммы — в `SHA256SUMS.txt` релиза, там же краткая инструкция и управление.

## Что это за игра

- Нативное окно 640×480 с заголовком **BloodSnake** целиком на Blood и официальном `pkg/ui`: панель 64 px, поле 24×16 квадратных клеток по 24 px (576×384), отступы 32 px по бокам и снизу.
- Пиксельная CGA-палитра: чёрный, голубой, пурпурный, белый; лёгкие горизонтальные CRT-полосы фона; короткие английские ретро-надписи.
- Механики: стены; старт в центре головой (12, 8) и телом (11, 8), (10, 8) длиной 3 вправо; еда только на свободной клетке; рост на 1 и +10 очков; каждые 5 съеденных — новый уровень; интервал тика `max(70, 180 − 15 × (уровень − 1))` мс без потолка номера уровня; запрет разворота на 180° и не более одного поворота за тик; столкновение со стеной или телом — Game Over; вход в уходящий хвост разрешён, если змейка не растёт; заполнение всех 384 клеток — победа.
- Рекорд сеанса обновляется на Game Over и победе, переживает рестарт и возврат в меню и теряется только при выходе из приложения.
- Игровая логика чистая и детерминированная: без UI, системного времени и ГСЧ; выбор клетки для еды передаётся снаружи. Один таймерный цикл через `cmds.after` с токеном поколения/эпохи: пауза останавливает цепочку, продолжение запускает новый тик на полный интервал, старые тики гасятся.
- Звук — короткие квадратные ретро-бипы, синтезированные через `pkg/audio` и проигрываемые в процессе системным `AudioToolbox` по FFI, без внешних процессов и аудио-движков.

## Веб-версия (WebAssembly)

- Тот же Blood-код (`state.blood`, `rules.blood`, `view.blood`, `runtime.blood`) собран в WebAssembly через штатный `ui.web` из Blood 0.0.22; `sound.blood` в wasm не тянет FFI `AudioToolbox`, а звуковые события `Runtime` отдаются в JS экспортом `drain_sound_events` (битовая маска событий) и синтезируются в браузере через Web Audio API.
- `web/` — веб-пакет: `frame.blood` (тонкие wasm-экспорты `ui.web.Surface` + `drain_sound_events`), `package.blood`, `package.lock`, `build.sh`; подробности — в [web/README.md](web/README.md).
- `docs/demo/` — играбельная страница: `surface.wasm` (0 импортов), `index.html`, свой мини-хост `app.js` поверх штатных JS-модулей `ui.web` (`abi.js`, `trap.js`, `window.js`, `render.js`). `app.js` после каждого шага забирает звуковые события из wasm и играет квадратные бипы через Web Audio API (атака/спад без щелчков; `AudioContext` создаётся по первому клику или клавише; ошибки Web Audio тихо отключают звук).
- `web/check-sound.mjs` — Playwright-проверка доставки звуковых событий до Web Audio и деградации без звука; результаты — `docs/research/web-sound-check.txt` и `docs/research/web-sound-check.png`.
- `docs/index.html` — лендинг для GitHub Pages со встроенной игрой и описанием проекта; `docs/.nojekyll` отключает Jekyll. Скриншоты нативной версии открываются в модальном окне (lightbox, `docs/lightbox.js`, без внешних библиотек): стрелки/кнопки `‹ ›`, счётчик, закрытие крестиком, кликом по фону и `Esc`, focus trap и возврат фокуса на ссылку, блокировка прокрутки; без JS ссылки ведут на файл изображения.
- `web/check-lightbox.mjs` — Playwright-проверка lightbox на десктопе и мобильном вьюпорте, fallback без JS и работы игры в iframe после модалки; результаты — `docs/research/web-lightbox-check.txt`, скриншоты — `docs/research/web-lightbox-{desktop,mobile}.png`.

## Требования

- macOS 15+ на Apple Silicon (arm64).
- Xcode Command Line Tools 16.3+ (Clang).
- **Blood 0.0.22** — версия зафиксирована в проекте: `toolchain: "0.0.22"` в `package.blood`, зависимости `pkg/ui` и `pkg/audio` прибиты к тегу `v0.0.22` в `package.lock`. Не обновляйте Blood и зависимости без согласования.
- Звук использует только системные фреймворки `AudioToolbox` и `CoreFoundation` (macOS/Apple Silicon); сторонних аудио-движков и зависимостей нет. Если звук недоступен, игра работает без ошибок.

## Установка Blood 0.0.22

Официальный установщик Blood и фиксация нужной версии:

```sh
curl -fsSLO https://github.com/anomalyco/blood/raw/HEAD/tools/install/install.sh &&
  sh install.sh
blood toolchain install 0.0.22
blood toolchain default 0.0.22
export PATH="$HOME/.blood/bin:$PATH"
blood --version
# blood 0.0.22
```

## Сборка, запуск и проверки

```sh
export PATH="$HOME/.blood/bin:$PATH"
blood pkg lock                       # восстановить зависимости по package.lock
blood check                          # статическая проверка
blood lint                           # линтер: 102 совета только из зависимостей (pkg/ui, pkg/audio, abi, ui.*)
blood test                           # 39 тестов, включая 3 property/fuzz-теста
BLOOD_NO_VERDICT_CACHE=1 blood test  # прогнать все 39 тестов без кэша вердиктов
blood test --fuzz 50                 # fuzz 3 property-тестов по 50 cases
blood build -o build/bloodsnake      # нативный Mach-O arm64
./build/bloodsnake                   # запуск окна 640×480 «BloodSnake»
```

`blood lint` завершается с кодом 0 и выдаёт только советы (`advice`) из зависимостей в `.blood/pkgs/` (`pkg/ui`, `pkg/audio`, `abi`, `ui.*` и их транзитивных пакетов); предупреждений по коду BloodSnake нет. Файла подавления `blood-lint.json` в репозитории нет.

Веб-сборка и локальный просмотр сайта:

```sh
./web/build.sh                       # wasm → docs/demo/surface.wasm + штатные JS ui.web
cd docs && python3 -m http.server    # сайт и игра локально: http://127.0.0.1:8000/
```

Для `./web/build.sh` нужны Blood 0.0.22 и `wasm-ld` (на macOS — `brew install lld`), см. [web/README.md](web/README.md). Скрипт пересобирает `docs/demo/surface.wasm` и копирует штатные JS-модули `ui.web`; нативная сборка и `main.blood` не затрагиваются.

## Промпт для агента: собрать и запустить

Скопируй этот текст любому агенту (Claude Code, Codex, opencode и т.п.), у которого есть терминал на этой машине и доступ к репозиторию:

```text
Собери и запусти игру BloodSnake из репозитория https://github.com/ignateff/BloodSnake (ветка main, Blood 0.0.22). Не меняй код игры, не обновляй Blood и зависимости, не заменяй движок.

1. Проверь окружение: `uname -sm` должен показать `Darwin arm64` (macOS Apple Silicon), `xcode-select -p` — установленные Xcode Command Line Tools 16.3+. Если это не macOS arm64 — остановись и сообщи, что сборка здесь невозможна.
2. Подготовь компилятор:
   export PATH="$HOME/.blood/bin:$PATH"
   blood --version   # ожидается: blood 0.0.22
   Если `blood` не найден или версия не 0.0.22, установи ровно 0.0.22 официальным установщиком:
   curl -fsSLO https://github.com/anomalyco/blood/raw/HEAD/tools/install/install.sh
   sh install.sh --version 0.0.22
   export PATH="$HOME/.blood/bin:$PATH"
3. Найди или склонируй репозиторий и перейди в него:
   git clone https://github.com/ignateff/BloodSnake.git && cd BloodSnake
   Если репозиторий уже есть локально — перейди в его корень, ветка main, и выполни git pull --ff-only.
4. Собери игру:
   export PATH="$HOME/.blood/bin:$PATH"
   blood pkg lock                      # при пустом кэше нужна сеть: скачает pkg/ui и pkg/audio v0.0.22
   blood check
   blood build -o build/bloodsnake     # ожидается: ok: built bloodsnake.main -> build/bloodsnake
5. Запусти нативное окно в фоне (нужен активный GUI-сеанс macOS):
   ./build/bloodsnake &
   Подожди 2–3 секунды и проверь, что процесс жив, а окно с заголовком «BloodSnake» размером 640×480 реально открылось (например, через CGWindowListCopyWindowInfo или screencapture). Если GUI-сеанса нет и окно не открывается — не считай запуск успешным, сообщи об этом как о блокере.
6. Убедись, что stdout/stderr пусты и процесс не падает. Игру можно оставить открытой для пользователя или закрыть (Esc в меню или закрыть окно) и проверить, что процесс завершился с кодом выхода 0.
7. Отчитайся на русском: версия Blood, выполненные команды, результаты check/build, факт открытия окна 640×480 и код выхода. Управление: стрелки/WASD — выбор в меню и повороты, Enter — старт/рестарт, Space — пауза/продолжить, Esc — в меню/выход.
```

## Управление

| Клавиши | Меню | Игра | Пауза | Game Over / Победа |
| --- | --- | --- | --- | --- |
| Стрелки / WASD | Выбор START / QUIT | Поворот (первый допустимый за тик, без 180°) | Игнорируется | Игнорируется |
| Enter | Подтвердить пункт (START — старт, QUIT — выход) | Игнорируется | Игнорируется | Рестарт |
| Space | Игнорируется | Пауза | Продолжить (новый тик на полный интервал) | Игнорируется |
| Esc | Выход из приложения | В меню | В меню | В меню |

Закрытие окна крестиком или Esc/QUIT в меню завершают процесс с кодом выхода 0.

## Звук и его деградация

- Звуки: еда, новый уровень, Game Over, победа, передвижение по меню, старт, пауза и продолжение. Победа даёт только звук победы, Game Over — только свой; стрелки в игре молчат.
- В веб-версии те же события и тоны синтезируются в браузере через Web Audio API (квадратная волна, огибающая 2 мс атака / 5 мс спад, без внешних файлов, библиотек и CDN); `AudioContext` создаётся после первого клика или клавиши, при недоступности/ошибке Web Audio игра молчит и работает дальше.
- Бипы синтезируются средствами `pkg/audio` (`ChipOsc` + `encode_wav_mono_i16`) и пишутся во временную папку `TMPDIR` как mono 16-bit 48 kHz WAV (`bloodsnake-<pid>-0..7.wav`).
- Проигрывание идёт в процессе через `AudioToolbox` по FFI (`AudioServicesCreateSystemSoundID`, `AudioServicesPlaySystemSound`, `AudioServicesDisposeSystemSoundID`); вызовы неблокирующие, игровой таймерный цикл один.
- При любой ошибке инициализации (файл, системный ID, AudioToolbox) звук отключается, банк освобождает уже созданное, игра продолжает работать без ошибок и падений.
- При выходе через Esc/QUIT системные ID освобождаются, WAV удаляются в `Bank.close`; при закрытии окна крестиком временные WAV подчищаются после выхода из `ui.run` (`cleanup_temp`).

## Архитектура и структура проекта

- `state.blood` — чистая модель: константы поля (24×16 = 384), `Pos`, `Direction`, `Phase`, `MenuItem`, `GameState`, формулы уровня и интервала.
- `rules.blood` — чистые переходы: старт, рестарт, меню, поворот, тик, еда, столкновения, победа, пауза, рекорд; RNG/еда передаются явно.
- `runtime.blood` — слой поверх `ui`: сообщения клавиш и тика, буфер поворота, один таймерный цикл (`gen` + `epoch`), выбор еды через `std.rand.Rng` на границе приложения, очередь звуковых событий.
- `view.blood` — отрисовка только чтением состояния: CGA-палитра, CRT-полосы, слоистые канвасы в лимитах `pkg/ui` (не более 128 треугольников и 256 штрихов на канвас).
- `sound.blood` — синтез тонов, WAV-кодирование, `AudioOut` сервис (живой слой на `AudioToolbox` и тихий слой для тестов/деградации), жизненный цикл временных WAV.
- `main.blood` — точка входа: `ui.run` с `provide { ui.WindowHost }`, выбор seed один раз на границе приложения, клавиатура, проигрывание событий звука, очистка WAV после закрытия окна.
- `web/` — вторая, браузерная точка входа через `ui.web`: `frame.blood` (wasm-экспорты для `ui.web.Surface<Msg>` и `drain_sound_events`), `package.blood`, `package.lock`, `build.sh`; `docs/demo/` — wasm и свой мини-хост `app.js` на штатных JS-модулях `ui.web`; `docs/index.html` — лендинг GitHub Pages (см. `docs/adr/0003-web-demo-ui-web.md`).
- `*_tests.blood` — unit- и property/fuzz-тесты логики, runtime-сценарии через headless `ui.Scene`/`FakeShell`, раскладка/лимиты канвасов, синтез WAV и деградация звука.
- `AGENTS.md`, `docs/agents/`, `GLOSSARY.md`, `docs/adr/` — правила агентов, доменный словарь и архитектурные решения; `docs/screenshot-{menu,game,paused,gameover}.png` — актуальные скриншоты окна, `docs/archive/screenshot-ticket3.png` — исторический скриншот тикета 3.

## Проверка (тикет 7)

- `blood check` — `ok: check` (код 0).
- `blood test` / `BLOOD_NO_VERDICT_CACHE=1 blood test` — 39 тестов найдено, 39 выполнено, 39 прошло, 0 упало, 0 пропущено; в том числе 3 property/fuzz-теста (`blood test --fuzz 50` — 3/3 property-теста прошли по 50 cases).
- `blood lint` — код 0; 102 совета `advice`, все из зависимостей `.blood/pkgs/` (`pkg/ui`, `pkg/audio`, `abi`, `ui.*`), по коду BloodSnake замечаний нет; подавление `blood-lint.json` отсутствует.
- `blood build -o build/bloodsnake` — `ok: built bloodsnake.main -> build/bloodsnake`; `file` — `Mach-O 64-bit executable arm64`.
- Реальный запуск `./build/bloodsnake`: процесс жив, окно `bloodsnake` с заголовком `BloodSnake` размером 640×480 найдено через `CGWindowListCopyWindowInfo`, в `TMPDIR` созданы 8 WAV, stdout и stderr пусты; завершение через `NSRunningApplication.terminate()` дало код выхода 0 и удалило все 8 WAV. Сценарии ввода (старт, еда, столкновение, пауза, рестарт, победа, Esc/QUIT) проверены headless-тестами `ui.Scene`/`FakeShell`: синтетический ввод клавиш в реальное окно в среде сборки недоступен без разрешения Accessibility.

## Статус и известные ограничения

- Автоматизировать нажатия клавиш в реальном окне в среде проверки не удалось (нет Accessibility), поэтому интерактивный сценарий покрыт headless-тестами; окно, заголовок, размер, звуковые файлы, завершение и код 0 проверены на реальном бинарнике.
- Слышимое проигрывание звука вручную не проверялось (в среде без аудио-вывода): синтез WAV, события и вызовы `AudioToolbox` подтверждены тестами и созданием 8 системных звуков при запуске.
- CI в репозитории не настроен: проверки локальные. Стандартные GitHub-hosted macOS-раннеры x64, а Blood 0.0.22 для этой сборки требует arm64; фиктивный workflow не добавлялся. Все четыре проверки (`check`, `lint`, `test`, `build`) зелёные локально.
- Рекорд живёт только в течение сеанса приложения и не сохраняется на диск (по спеке).
- При аварийном завершении процесса (`SIGKILL`) временные WAV в `TMPDIR` могут остаться; штатное закрытие окна, Esc и QUIT их удаляет.
- Веб-демо: звук через Web Audio API (после первого клика/клавиши) и только клавиатура (без тач-кнопок); собрано и проверено локально в Chromium (десктоп и мобильный вьюпорт, подпуть `/BloodSnake/`). Playwright-проверка подтверждает доставку звуковых событий в Web Audio (растущее число запусков осцилляторов на еду/меню/старт/паузу/продолжение/Game Over) без ошибок консоли; слышимая проверка требует ручного прослушивания в браузере с аудиоустройством. Сайт — статика `docs/`, публикуется через GitHub Pages из `main` / `/docs`, без Actions workflow; на момент подготовки PR Pages ещё не был включён и включается после мержа.

## Скриншоты

Скриншоты сняты с реального окна 640×480 (`screencapture -l`) на Blood 0.0.22:

- [Игровой экран](docs/screenshot-game.png) — встроен выше
- [Меню START/QUIT](docs/screenshot-menu.png)
- [Пауза](docs/screenshot-paused.png)
- [Game Over](docs/screenshot-gameover.png)

Исторический скриншот тикета 3 (752×592, старое окно без меню и оверлеев) перенесён в [docs/archive/screenshot-ticket3.png](docs/archive/screenshot-ticket3.png) и не является актуальным.

## Документация

- `AGENTS.md` — правила работы агентов и подключённые скилы
- `docs/agents/` — issue tracker, triage-метки, доменные документы
- `GLOSSARY.md` — доменные термины игры
- `docs/adr/` — архитектурные решения, в том числе `0003-web-demo-ui-web.md` о веб-демо через `ui.web`
- `web/README.md` — веб-сборка (`./web/build.sh`), требования и проверка wasm
- `docs/research/web-demo.md` — исследование `ui.web`, прототип и план публикации на GitHub Pages
