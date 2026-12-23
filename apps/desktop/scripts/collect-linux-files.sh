#!/usr/bin/env bash
# Gather the Linux release files into one folder under their release names:
#
#   iLoathePDF_<version>_amd64.AppImage / .deb, each with its .sig
#       what installed copies update from (write-update-manifest.py)
#   iLoathePDF-linux.AppImage, iLoathePDF-linux.deb
#       the same files under names that never change, for the website's links
#
#   bash scripts/collect-linux-files.sh <output dir>
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
out="$1"
bundle="$root/src-tauri/target/release/bundle"
version="$(node -p "require('$root/package.json').version")"
mkdir -p "$out"

for kind in appimage:AppImage deb:deb; do
  ext="${kind#*:}"
  files=("$bundle/${kind%%:*}"/*"$ext")
  [[ ${#files[@]} -eq 1 && -f "${files[0]}" ]] || { echo "expected one .$ext, found: ${files[*]}" >&2; exit 1; }
  [[ -f "${files[0]}.sig" ]] || { echo "no signature next to ${files[0]}. Is TAURI_SIGNING_PRIVATE_KEY set?" >&2; exit 1; }
  cp "${files[0]}" "$out/iLoathePDF_${version}_amd64.$ext"
  cp "${files[0]}.sig" "$out/iLoathePDF_${version}_amd64.$ext.sig"
  cp "${files[0]}" "$out/iLoathePDF-linux.$ext"
done
ls -lh "$out"
