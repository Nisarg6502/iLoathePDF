#!/usr/bin/env bash
# macOS and Linux twin of build-sidecar.ps1: freeze the Python document engine into
# build/sidecar/iloathepdf-sidecar/, which tauri.conf.json ships as the app
# resource "sidecar/", and prove it works. What goes in: sidecar.spec.
#
#   bash scripts/build-sidecar.sh
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
python="$root/.venv/bin/python"
dist="$root/build/sidecar"
work="$root/build/pyinstaller"

if [[ ! -x "$python" ]]; then
  echo "venv not found at $python. Create it with: python3 -m venv .venv" >&2
  exit 1
fi

echo "Freezing the document engine..."
export PYINSTALLER_ZLIB_COMPRESSION_LEVEL=0  # see sidecar.spec
"$python" -m PyInstaller --noconfirm --distpath "$dist" --workpath "$work" "$root/scripts/sidecar.spec"

exe="$dist/iloathepdf-sidecar/iloathepdf-sidecar"
if [[ ! -x "$exe" ]]; then
  echo "expected executable not produced at $exe" >&2
  exit 1
fi

echo "Checking every tool in the frozen engine..."
"$python" "$root/scripts/check-frozen-engine.py" "$exe"

size="$(du -sh "$dist" | cut -f1)"
echo "Engine built and answering: $exe ($size)"
