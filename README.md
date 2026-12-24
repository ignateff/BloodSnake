# BloodSnake

Классическая «Змейка» на [Blood](https://github.com/anomalyco/blood) для macOS.

> **Статус: играется.** Окно 640×480: меню START/QUIT, поле 24×16, пауза, Game Over и победа, рекорд сеанса, CRT-полосы и короткие ретро-звуки.

## Требования

- macOS 15+ на Apple Silicon (arm64)
- Xcode Command Line Tools 16.3+ (Clang)
- **Blood 0.0.22** — версия зафиксирована владельцем и проектом (`toolchain: "0.0.22"` в `package.blood`, зависимости закреплены в `package.lock`). Не обновляйте Blood и зависимости без согласования.
- Звук — системный `AudioToolbox` (фреймворки `AudioToolbox` и `CoreFoundation`, только macOS/Apple Silicon); внешних аудио-движков и процессов нет. Если звук недоступен, игра работает без ошибок.

Проверка версии:

```sh
export PATH="$HOME/.blood/bin:$PATH"
blood --version
# blood 0.0.22
```

## Сборка и запуск

```sh
export PATH="$HOME/.blood/bin:$PATH"
blood pkg lock                       # восстановить зависимости по package.lock
blood check                          # статическая проверка
blood lint                           # линтер (советы из pkg/ui — не ошибки проекта)
blood test                           # тесты
blood build -o build/bloodsnake      # нативный бинарник arm64 в build/
./build/bloodsnake                   # запуск окна 640×480 «BloodSnake»
```

В `blood lint` выводятся предупреждения-советы из зависимостей `pkg/ui` и `pkg/audio` в `.blood/pkgs/`; они не относятся к коду BloodSnake, и команда завершается с кодом 0.

## Управление

| Клавиши | Действие |
| --- | --- |
| Стрелки / WASD | В меню — выбор START/QUIT; в игре — направление движения |
| Enter | Старт / рестарт / подтверждение QUIT |
| Space | Пауза / продолжение |
| Esc | Из игры — в меню; в меню — выход |

Закрытие окна или Esc в меню завершают процесс с кодом выхода 0.

## Звук

- Короткие квадратные ретро-бипы синтезируются средствами `pkg/audio` (`ChipOsc` + `encode_wav_mono_i16`) и пишутся во временную папку `TMPDIR` как mono 16-bit 48 kHz WAV.
- В процессе звук проигрывает системный `AudioToolbox` по FFI (`AudioServicesCreateSystemSoundID`, `AudioServicesPlaySystemSound`); вызовы неблокирующие, игровой таймерный цикл один.
- События: еда, новый уровень, Game Over, победа, передвижение по меню, старт, пауза и продолжение. Победа даёт только звук победы, Game Over — только свой; стрелки в игре молчат.
- При любой ошибке инициализации (файл, ID, AudioToolbox) звук отключается, игра продолжает работать без ошибок. При выходе через Esc/QUIT созданные ID и WAV освобождаются.

## Проверка (тикет 6)

- `blood check`, `blood lint` (советы только из зависимостей), `blood test` (38 тестов, включая синтез WAV, события звука и деградацию) и `blood build -o build/bloodsnake` — успешно.
- Бинарник `build/bloodsnake` запущен на macOS: процесс жив, через `CGWindowListCopyWindowInfo` найдено окно `bloodsnake` «BloodSnake» размером 640×480, 8 WAV созданы в `TMPDIR` (значит `AudioServicesCreateSystemSoundID` вернул rc=0), в stdout/stderr ошибок нет; окно закрыто через `NSRunningApplication.terminate()` с кодом выхода 0.
- Слышимую проверку в среде без аудио-вывода сделать нельзя: воспроизведение подтверждено FFI-вызовами и тестами, ручное прослушивание остаётся на стороне пользователя.

## Скриншот

_Место под скриншот: будет добавлен в тикете 7._

<!-- ![BloodSnake](docs/screenshot.png) -->

## Документация

- `AGENTS.md` — правила работы агентов и подключённые скилы
- `docs/agents/` — issue tracker, triage-метки, доменные документы
- `GLOSSARY.md` — доменные термины игры
- `docs/adr/` — архитектурные решения
