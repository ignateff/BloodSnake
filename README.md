# BloodSnake

Классическая «Змейка» на [Blood](https://github.com/anomalyco/blood) для macOS.

> **Статус: в разработке.** Тикет 1 добавляет только каркас репозитория и smoke-окно; игровая логика, поле и меню появятся в тикетах 2–5.

## Требования

- macOS 15+ на Apple Silicon (arm64)
- Xcode Command Line Tools 16.3+ (Clang)
- **Blood 0.0.22** — версия зафиксирована владельцем и проектом (`toolchain: "0.0.22"` в `package.blood`, зависимости закреплены в `package.lock`). Не обновляйте Blood и зависимости без согласования.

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

В `blood lint` выводятся предупреждения-советы из зависимостей `pkg/ui` в `.blood/pkgs/`; они не относятся к коду BloodSnake, и команда завершается с кодом 0.

## Управление

| Клавиши | Действие |
| --- | --- |
| Стрелки / WASD | Направление движения (в smoke-окне — отклик «последняя клавиша») |
| Enter | Подтверждение / старт игры |
| Space | Пауза / продолжение |
| Esc | Назад / выход из игры |

В smoke-окне тикета 1 нажатия стрелок, WASD, Enter и Space показывают последнюю клавишу, а первое нажатие запускает таймер: счётчик тиков и мигающая полоса обновляются каждые 250 мс. Esc или закрытие окна завершают процесс с кодом выхода 0.

## Smoke-проверка (тикет 1)

- `blood check`, `blood lint`, `blood test` (4 теста, включая headless-проверку клавиши, таймера и Esc) и `blood build -o build/bloodsnake` — успешно.
- Бинарник `build/bloodsnake` (Mach-O 64-bit arm64) запущен на macOS: процесс жив, через `CGWindowListCopyWindowInfo` найдено окно процесса `bloodsnake` размером 640×480; завершение через `NSRunningApplication.terminate()` дало код выхода 0 без вывода в stdout/stderr.
- Ограничение среды: `screencapture` и синтетические нажатия клавиш недоступны без разрешений Screen Recording/Accessibility, поэтому отклик на клавиши и таймер подтверждены headless-тестами `ui.Scene`, а окно — списком окон CoreGraphics.

## Скриншот

_Место под скриншот: будет добавлен в тикете 7._

<!-- ![BloodSnake](docs/screenshot.png) -->

## Документация

- `AGENTS.md` — правила работы агентов и подключённые скилы
- `docs/agents/` — issue tracker, triage-метки, доменные документы
- `GLOSSARY.md` — доменные термины игры
- `docs/adr/` — архитектурные решения
