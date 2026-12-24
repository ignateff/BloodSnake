#!/usr/bin/env bash
# Build the BloodSnake Wasm surface with `pkg/ui/web` and copy it together with
# the stock browser JS modules into docs/demo/.
#
# Requirements: Blood 0.0.22 and wasm-ld (Homebrew lld on macOS: `brew install lld`).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/.." && pwd)"
out="$root/docs/demo"
blood="${BLOOD:-blood}"
stage="$root/.blood/web"

mkdir -p "$stage/modules" "$out"

sha256() {
    if command -v shasum >/dev/null 2>&1; then
        shasum -a 256 "$@"
    else
        sha256sum "$@"
    fi
}

# Stage a standalone web package: the game sources are reused unchanged, only
# web/frame.blood adds the Wasm exports on top of `ui.web`.
cp "$root/state.blood" "$root/rules.blood" "$root/view.blood" \
    "$root/runtime.blood" "$root/sound.blood" "$stage/"
cp "$here/frame.blood" "$here/package.blood" "$here/package.lock" "$stage/"

key=$(
    {
        sha256 "$(command -v "$blood")" "$here/build.sh" "$here/package.blood" "$here/package.lock" \
            "$stage/state.blood" "$stage/rules.blood" "$stage/view.blood" \
            "$stage/runtime.blood" "$stage/sound.blood" "$stage/frame.blood"
        printf 'lto=%s\0no_lto=%s\0cpu=%s\n' "${BLOOD_LTO:-}" "${BLOOD_NO_LTO:-}" "${BLOOD_CPU:-}"
    } | sha256 | cut -d' ' -f1
)
cached="$stage/modules/$key.wasm"
if [[ ! -f "$cached" ]]; then
    (
        cd "$stage"
        if [[ -z "$(find .blood/pkgs -maxdepth 2 -name package.blood 2>/dev/null | head -n1)" ]]; then
            "$blood" pkg fetch
        fi
        "$blood" --db db load .
        "$blood" --db db build bloodsnake-web --cdylib --target wasm32-unknown-unknown -o surface.wasm
        cp surface.wasm "modules/$key.tmp"
        mv "modules/$key.tmp" "modules/$key.wasm"
        # Content-hash filenames only. Keep the eight latest builds.
        ls -t modules/*.wasm | tail -n +9 | while read -r old; do rm -f "$old"; done
    )
fi

web_pkg=""
for d in "$stage"/.blood/pkgs/*/; do
    if grep -q 'name: "ui.web"' "$d/package.blood" 2>/dev/null; then
        web_pkg="$d"
        break
    fi
done
[[ -n "$web_pkg" ]] || { printf 'ui.web package not found in %s/.blood/pkgs\n' "$stage" >&2; exit 1; }

install -m 0644 "$cached" "$out/surface.wasm"
# Stock JS modules of ui.web; host.js and editor.js are not needed by the demo.
install -m 0644 "$web_pkg/js/"{abi.js,trap.js,window.js,render.js} "$out/"
# BloodSnake's frame.blood exports drain_sound_events; expose it on the stock
# loader's returned surface object (the only local change to window.js).
python3 - "$out/window.js" <<'PY'
import sys
path = sys.argv[1]
with open(path, encoding="utf-8") as f:
    src = f.read()
anchor = "\n    edit(now, id, command, anchor, caret, data = '', basis = undefined) {"
if "soundEvents()" not in src:
    if src.count(anchor) != 1:
        raise SystemExit(f"window.js: edit anchor not found exactly once in {path}")
    method = (
        "\n    // BloodSnake: drain queued sound events (bitmask, bit i = sound.Event index)."
        "\n    // Clears the queue; 0 when the surface is closed or the export is missing."
        "\n    soundEvents() {"
        "\n      if (dead || typeof e.drain_sound_events !== 'function') return 0"
        "\n      return e.drain_sound_events(handle) >>> 0"
        "\n    },"
    )
    src = src.replace(anchor, method + anchor, 1)
    with open(path, "w", encoding="utf-8") as f:
        f.write(src)
PY
printf 'web: built %s (%s bytes), copied JS modules from %s\n' \
    "${out#"$root"/}/surface.wasm" "$(wc -c < "$out/surface.wasm" | tr -d ' ')" "${web_pkg#"$stage"/.blood/pkgs/}"
