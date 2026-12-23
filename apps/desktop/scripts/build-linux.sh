#!/usr/bin/env bash
# Build the Linux packages (.AppImage and .deb, x86_64) end to end: Python
# venv, Ghostscript, Tesseract, the frozen document engine, then the Tauri
# bundles. Used by .github/workflows/release-desktop.yml and linux-app.yml.
#
#   bash scripts/build-linux.sh
#
# Build on the oldest distribution the app should run on (CI: Ubuntu 22.04).
# Everything here links to the build machine's glibc, and a program built
# against a newer glibc does not start on an older one.
#
# Needs (apt): build-essential curl file patchelf xdg-utils libssl-dev
# libgtk-3-dev libwebkit2gtk-4.1-dev librsvg2-dev squashfs-tools tesseract-ocr tesseract-ocr-eng
#
# With TAURI_SIGNING_PRIVATE_KEY set (releases), both packages also get the
# signature (.sig) that installed copies check an update against.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

if [[ ! -x .venv/bin/python ]]; then
  echo "Creating the Python venv..."
  "${PYTHON:-python3}" -m venv .venv
fi
.venv/bin/python -m pip install --quiet --upgrade pip
.venv/bin/python -m pip install --quiet -r sidecar/requirements.txt

if [[ -x vendor/ghostscript/bin/gs && -z "${REBUILD_GHOSTSCRIPT:-}" ]]; then
  echo "Using the Ghostscript already in vendor/ (REBUILD_GHOSTSCRIPT=1 to rebuild)."
else
  bash scripts/build-ghostscript.sh
fi
bash scripts/vendor-tesseract-linux.sh
bash scripts/build-sidecar.sh

# linuxdeploy, which assembles the AppImage, is itself an AppImage; this lets
# it run on build machines without FUSE. Its bundled strip is old enough to
# corrupt libraries made by newer toolchains, the engine's included.
export APPIMAGE_EXTRACT_AND_RUN=1
export NO_STRIP=true

# The AppImage is assembled without the engine, Ghostscript and Tesseract:
# linuxdeploy would copy every library in them a second time.
# pack-linux.sh puts them in, and signs both packages once they are final.
npx tauri build --verbose --bundles deb --config '{"bundle":{"createUpdaterArtifacts":false}}'
npx tauri bundle --verbose --bundles appimage --config '{"bundle":{"createUpdaterArtifacts":false,"resources":null}}'
bash scripts/pack-linux.sh

echo "Built:"
ls -lh src-tauri/target/release/bundle/appimage/*.AppImage* src-tauri/target/release/bundle/deb/*.deb*
