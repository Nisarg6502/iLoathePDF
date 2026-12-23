#!/usr/bin/env bash
# Run check-linux-package.sh inside a clean distribution container.
#
#   bash scripts/check-linux-in-container.sh <image> <appimage|deb> <file> <screenshot dir>
#   e.g. debian:12 deb out/iLoathePDF-linux.deb shots
set -euo pipefail

image="$1"
kind="$2"
file="$(realpath "$3")"
mkdir -p "$4"
shots="$(realpath "$4")"
scripts="$(cd "$(dirname "$0")" && pwd)"

case "$image" in
  fedora:*)
    # What any Fedora desktop already has; an AppImage leaves the graphics
    # stack and fonts to the system.
    setup="dnf install -y -q python3 xorg-x11-server-Xvfb xauth dbus-daemon ImageMagick procps-ng which diffutils \
      mesa-libEGL mesa-libGL mesa-libgbm mesa-dri-drivers libglvnd-gles fontconfig dejavu-sans-fonts libX11 libxcb fribidi harfbuzz freetype libgpg-error p11-kit"
    ;;
  *)
    setup="apt-get update -qq && apt-get install -y -qq --no-install-recommends python3 xvfb xauth dbus dbus-x11 imagemagick procps > /dev/null"
    [[ "$kind" == "appimage" ]] && setup+=" && apt-get install -y -qq libegl1 libgl1 libgbm1 libfontconfig1 libfribidi0 libharfbuzz0b fonts-dejavu-core > /dev/null"
    ;;
esac

name="${image//[:\/]/-}-$kind"
docker run --rm --shm-size=1g \
  -e DEBIAN_FRONTEND=noninteractive -e APPIMAGE_EXTRACT_AND_RUN=1 \
  -v "$scripts:/scripts:ro" -v "$(dirname "$file"):/packages" -v "$shots:/shots" \
  "$image" bash -c "$setup && bash /scripts/check-linux-package.sh $kind '/packages/$(basename "$file")' '/shots/$name.png'"
