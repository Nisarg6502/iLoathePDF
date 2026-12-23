#!/usr/bin/env bash
# Prove a built Linux package works on a machine that did not build it:
#
#  1. its engine runs, with the bundled Ghostscript and Tesseract;
#  2. the app starts, stays up and starts its engine;
#  3. a screenshot of the window is saved for a person to look at;
#  4. a second launch with a file is handed to the running app, which does the
#     job; and a launch for one job alone does it and quits.
#
# Meant for a clean system: a missing library shows up only where no
# development packages hide it. Needs python3, xvfb, dbus, ImageMagick.
#
#   bash scripts/check-linux-package.sh appimage <file.AppImage> <screenshot.png>
#   bash scripts/check-linux-package.sh deb <file.deb> <screenshot.png>     (as root)
set -euo pipefail

kind="$1"
package="$(realpath "$2")"
shot="$3"
here="$(cd "$(dirname "$0")" && pwd)"

if [[ -z "${INSIDE_SESSION:-}" ]]; then
  # The app needs a display, and a session bus to find a copy already open.
  export INSIDE_SESSION=1
  exec dbus-run-session -- xvfb-run -a -s "-screen 0 1280x900x24" bash "$0" "$kind" "$package" "$shot"
fi

for tool in gs tesseract; do
  if command -v "$tool" > /dev/null; then
    echo "$tool is installed here, so this could not tell whether the bundled one is used" >&2
    exit 1
  fi
done

work="$(mktemp -d)"
log="$work/app.log"
case "$kind" in
  appimage)
    chmod +x "$package"
    (cd "$work" && "$package" --appimage-extract > /dev/null)
    tree="$work/squashfs-root"
    app=("$package")
    ;;
  deb)
    apt-get install -y "$package"
    tree="/"
    app=("/usr/bin/$(dpkg -L "$(dpkg-deb -f "$package" Package)" | sed -n 's|^/usr/bin/||p' | head -1)")
    ;;
  *) echo "unknown package kind: $kind" >&2; exit 1 ;;
esac

desktop="$(grep -l iLoathePDF "$tree"/usr/share/applications/*.desktop | head -1)"
echo "Desktop entry:"
cat "$desktop"
# Problems that do not stop the rest from being checked are collected, so one
# run shows them all.
problems=()
problem() { echo "PROBLEM: $1" >&2; problems+=("$1"); }
grep -q '^MimeType=.*application/pdf' "$desktop" || problem "not offered for PDFs"
# %F hands over plain paths; %U would hand over file:// addresses, which the
# app does not read.
grep -qE '^Exec=.* %[Ff]' "$desktop" || problem "the desktop entry does not pass files on"

echo "1. Engine, Ghostscript and Tesseract..."
engine="$(find "$tree/usr/lib" -type f -name iloathepdf-sidecar | head -1)"
[[ -n "$engine" ]] || { echo "no engine in the package" >&2; exit 1; }
python3 "$here/check-linux-engine.py" "$engine" || problem "the engine check failed"

fail() {
  echo "$1" >&2
  cat "$log" >&2 || true
  ls -la "$work" >&2
  exit 1
}

engine_running() { pgrep -f 'sidecar/iloathepdf-sidecar$' > /dev/null; }

wait_for() {
  local i
  for ((i = 0; i < $2; i++)); do
    compgen -G "$1" > /dev/null && return 0
    sleep 1
  done
  return 1
}

if [[ "$kind" == "appimage" ]]; then
  # All of them at once: the loader itself stops at the first.
  echo "Libraries the AppImage expects this system to have, and it does not:"
  LD_LIBRARY_PATH="$tree/usr/lib:$tree/usr/lib/x86_64-linux-gnu" \
    ldd "$tree/usr/bin/iloathepdf" | grep 'not found' || echo "none"
fi

echo "2. Starting the app..."
"${app[@]}" > "$log" 2>&1 &
pid=$!
for ((i = 0; i < 40; i++)); do
  engine_running && break
  kill -0 "$pid" 2>/dev/null || fail "the app exited on its own"
  sleep 1
done
engine_running || fail "the app is up but its engine is not running"
# Time for the page to paint, and for a crash just after the start to show.
sleep 6
kill -0 "$pid" 2>/dev/null || fail "the app exited shortly after starting"
echo "app and engine running (engine up after about $i s)"

echo "3. Screenshot..."
import -window root "$shot"
# A window that never painted is one flat colour.
colours="$(identify -format '%k' "$shot")"
echo "$colours colours"
[[ "$colours" -gt 200 ]] || problem "the window looks blank"

echo "4a. A job handed to the running app..."
python3 "$here/check-linux-engine.py" --make-pdf "$work/a.pdf"
python3 "$here/check-linux-engine.py" --make-pdf "$work/b.pdf"
timeout 30 "${app[@]}" --run compress "$work/a.pdf" >> "$log" 2>&1 || problem "the second launch did not hand over and exit"
wait_for "$work/a-*.pdf" 60 || problem "the running app wrote nothing next to the file"
kill -0 "$pid" 2>/dev/null || problem "the app quit after the job"
pkill -f 'sidecar/iloathepdf-sidecar$' || true
kill "$pid" || true
pkill -i -x iloathepdf || true
wait "$pid" 2>/dev/null || true
sleep 3

echo "4b. A job with the app closed..."
"${app[@]}" --run merge "$work/a.pdf" "$work/b.pdf" >> "$log" 2>&1 &
pid=$!
wait_for "$work/merged*.pdf" 90 || problem "merge wrote nothing next to the files"
import -window root "${shot%.png}-quick-action.png" || true
for ((i = 0; i < 60; i++)); do
  kill -0 "$pid" 2>/dev/null || break
  sleep 1
done
kill -0 "$pid" 2>/dev/null && problem "the app is still running after its job finished"
ls "$work"
cat "$log"
rm -rf "$work"
if [[ ${#problems[@]} -gt 0 ]]; then
  printf 'FAILED: %s\n' "${problems[@]}" >&2
  exit 1
fi
echo "$kind check passed"
