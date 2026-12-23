#!/usr/bin/env bash
# TEMPORARY, removed before merging: does a bigger squashfs block slow the start?
# Time from launching the AppImage (mounted with FUSE, cold disk cache) until
# its engine runs, for 0.15.0 and for this build at several block sizes.
set -euo pipefail
new="$(realpath "$1")"; old="$(realpath "$2")"; chmod +x "$new" "$old"
if [[ -z "${INSIDE_SESSION:-}" ]]; then
  export INSIDE_SESSION=1
  exec dbus-run-session -- xvfb-run -a -s "-screen 0 1280x900x24" bash "$0" "$new" "$old"
fi
work="$(mktemp -d)"; cd "$work"
"$new" --appimage-extract > /dev/null
echo "Biggest files (KB):"; find squashfs-root -type f -printf "%k %P\n" | sort -rn | sed -n 1,30p
head -c "$("$new" --appimage-offset)" "$new" > loader
for block in 128K 256K 1M; do
  mksquashfs squashfs-root files -root-owned -noappend -no-progress -quiet -comp zstd -Xcompression-level 22 -b "$block" > /dev/null
  cat loader files > "new-$block"; chmod 755 "new-$block"; rm files
done
ln -s "$old" old-0.15.0
for round in 1 2 3 4 5 6; do
  for file in old-0.15.0 new-128K new-256K new-1M; do
    sync; echo 3 | sudo tee /proc/sys/vm/drop_caches > /dev/null
    start=$(date +%s%N)
    "./$file" > /dev/null 2>&1 &
    until pgrep -f 'sidecar/iloathepdf-sidecar$' > /dev/null; do
      sleep 0.02
      (( $(date +%s%N) - start < 60000000000 )) || { echo "$file never started its engine"; exit 1; }
    done
    echo "$file $(( ($(date +%s%N) - start) / 1000000 ))" >> times
    sleep 1; pkill -f usr/bin/iloathepdf || true; pkill -f iloathepdf-sidecar || true; sleep 2
  done
done
for file in old-0.15.0 new-128K new-256K new-1M; do
  echo "$file: $(( $(stat -Lc %s "$file") / 1000000 )) MB, ms until the engine runs: $(awk -v f="$file" '$1==f {print $2}' times | sort -n | tr '\n' ' ')"
done
