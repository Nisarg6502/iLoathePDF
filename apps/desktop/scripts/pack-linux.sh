#!/usr/bin/env bash
# Finish the Linux packages build-linux.sh made: complete the AppImage, pack
# both as small as they go, prove the engine in each does every job, sign them.
#
#   bash scripts/pack-linux.sh
#
# Tauri packs a .deb with gzip and an AppImage at zstd's default level, with no
# setting for either. The same files take a fifth less with xz (which every
# dpkg reads) and zstd's highest level (which the AppImage's own loader reads).
#
# Needs: dpkg-deb, mksquashfs (squashfs-tools), the engine's venv
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"
bundle="$root/src-tauri/target/release/bundle"
deb="$(ls "$bundle"/deb/*.deb)"
appimage="$(ls "$bundle"/appimage/*.AppImage)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
size() { du -m "$1" | cut -f1; }

echo "Packing $(basename "$deb") ($(size "$deb") MB)..."
dpkg-deb -R "$deb" "$work/deb"
dpkg-deb --root-owner-group -Zxz -z9 -Sextreme -b "$work/deb" "$deb"
echo "-> $(size "$deb") MB"

echo "Completing $(basename "$appimage") ($(size "$appimage") MB without the engine)..."
(cd "$work" && "$appimage" --appimage-extract > /dev/null)
tree="$work/squashfs-root"
# Exactly what the .deb has, in the same place.
resources="usr/lib/iLoathePDF"
[[ -x "$work/deb/$resources/sidecar/iloathepdf-sidecar" ]] || { echo "the .deb has no engine in $resources" >&2; exit 1; }
[[ ! -e "$tree/$resources/sidecar" ]] || { echo "the AppImage already has an engine" >&2; exit 1; }
mkdir -p "$tree/$resources"
cp -a "$work/deb/$resources/." "$tree/$resources/"
# An AppImage is its loader followed by a squashfs image. The loader stays.
head -c "$("$appimage" --appimage-offset)" "$appimage" > "$work/loader"
# 128K blocks: 1M ones save another 9 MB, but the app then takes 0.72 s to start
# instead of 0.58 (measured from a cold disk, 0.15.0 took 0.58).
mksquashfs "$tree" "$work/files" -root-owned -noappend -no-progress -comp zstd -Xcompression-level 22 -b 128K
cat "$work/loader" "$work/files" > "$appimage"
chmod 755 "$appimage"
echo "-> $(size "$appimage") MB"

rm -rf "$tree"
(cd "$work" && "$appimage" --appimage-extract > /dev/null)

# Tauri writes the package type into the app, and in-app updates go by it. The
# app may also contain every type's name, so compare: each has its own once more.
marks() { grep -aoF "__TAURI_BUNDLE_TYPE_VAR_$1" "$2/usr/bin/iloathepdf" | wc -l || true; }
if [[ "$(marks UNK "$work/deb")$(marks UNK "$tree")" != 00 ]] ||
  (("$(marks DEB "$work/deb")" <= "$(marks DEB "$tree")")) ||
  (("$(marks APP "$tree")" <= "$(marks APP "$work/deb")")); then
  echo "the packages are not marked as a .deb and an AppImage: in-app updates would fail" >&2
  exit 1
fi

echo "Checking every tool in both..."
for packaged in "$work/deb" "$tree"; do
  .venv/bin/python scripts/check-frozen-engine.py "$packaged/$resources/sidecar/iloathepdf-sidecar"
done

if [[ -n "${TAURI_SIGNING_PRIVATE_KEY:-}" ]]; then
  # Bound to the version, as Tauri does it: an older release cannot be passed
  # off as a new one.
  version="$(node -p "require('./package.json').version")"
  for file in "$deb" "$appimage"; do
    npx tauri signer sign --app-version "$version" "$file"
    base64 -d "$file.sig" | grep -q $'\t'"version:$version\$" || { echo "$file.sig does not name version $version" >&2; exit 1; }
  done
else
  echo "No TAURI_SIGNING_PRIVATE_KEY: no update signatures."
fi
