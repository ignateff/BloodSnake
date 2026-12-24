# AGENTS.md — BloodSnake

Правила работы агентов в репозитории `ignateff/BloodSnake`.

## Agent skills

- **Issue tracker** — GitHub Issues в `ignateff/BloodSnake`, см. `docs/agents/issue-tracker.md`.
- **Triage labels** — стандартные метки `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`, см. `docs/agents/triage-labels.md`.
- **Domain docs** — single-context: `GLOSSARY.md` и `docs/adr/`, см. `docs/agents/domain.md`.

## Правила проекта

- **Blood 0.0.22** зафиксирован: `toolchain: "0.0.22"` в `package.blood`, зависимости прибиты в `package.lock`. Не обновлять версию Blood и зависимости без согласования. После изменения зависимостей запускать `blood pkg lock`.
- **Ветка и PR:** работа идёт в ветке `ignateff/bloodsnake` (от `main`), один PR открывается после тикета 7. В `main` не коммитить, чужие ветки и worktree не трогать.
- **Проверки перед коммитом:** `export PATH="$HOME/.blood/bin:$PATH"`, затем `blood check`, `blood lint`, `blood test`, `blood build -o build/bloodsnake`. Все команды должны завершаться успешно. Предупреждения `blood lint` из `.blood/pkgs/` (`pkg/ui`, `pkg/audio`, `abi`, `ui.*` и их транзитивные пакеты) — это советы по зависимостям, а не ошибки нашего кода; подавлений линта в проекте нет.
- **Язык:** README и отчёты — на простом русском. Код, имена и комментарии — по-английски или по-русски, но единообразно внутри файла; новые доменные термины брать из `GLOSSARY.md`.
- **UI:** нативное окно через `pkg/ui` и `ui.run` с `provide { ui.WindowHost }`; таймер — одна цепочка `cmds.after` с токеном поколения (см. `docs/adr/0001-*.md`).
- **Игровая логика:** детерминированные чистые переходы состояния, RNG и еда передаются явно (см. `docs/adr/0002-*.md`); тесты — `blood test`, по возможности headless через `ui.Scene`/`ui.FakeShell`.
- **Веб-демо:** вторая точка входа через штатный `ui.web` (`web/frame.blood` + свой мини-хост `docs/demo/app.js` поверх штатных JS-модулей `ui.web`); нативные `state/rules/view/runtime` переиспользуются без изменений. Сборка — `./web/build.sh` (нужны Blood 0.0.22 и `wasm-ld` из Homebrew `lld`), результат — `docs/demo/surface.wasm` и штатные JS `ui.web`; подробности в `web/README.md` и `docs/adr/0003-web-demo-ui-web.md`. Звук в вебе — Web Audio API по событиям `Runtime` через экспорт `drain_sound_events` (после первого клика/клавиши); тач-управления нет — это осознанное ограничение, не баг.
- **GitHub Pages:** `docs/` — статика сайта (`docs/index.html` — лендинг, `docs/demo/` — игра, `docs/.nojekyll`), все пути относительные, т.к. сайт живёт в подпути `/BloodSnake/`. Публикация из `main` / `/docs` без Actions workflow; `.github/workflows` не добавлять без scope `workflow`. Нативные проверки (`blood check`, `blood lint`, `blood test`, `blood build`) обязательны как раньше; перед PR также запускать `./web/build.sh`.
- **Документы:** доменные термины — в `GLOSSARY.md`, архитектурные решения — в `docs/adr/`.
