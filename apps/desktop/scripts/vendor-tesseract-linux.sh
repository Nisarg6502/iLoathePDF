#!/usr/bin/env bash
# Copy the distribution's Tesseract into vendor/tesseract/, so OCR works on a
# machine that has none, laid out the way the engine expects
# (sidecar/ops/_common.py, pdf_ocr.py):
#
#   vendor/tesseract/tesseract         the program
#   vendor/tesseract/lib/              every library it needs beyond the basics
#   vendor/tesseract/tessdata/         English data, the "pdf" config, pdf.ttf
#
# Needs: apt-get install tesseract-ocr tesseract-ocr-eng patchelf
#
#   bash scripts/vendor-tesseract-linux.sh
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
dest="$root/vendor/tesseract"
program="$(command -v tesseract)"
eng="$(find /usr/share/tesseract-ocr -name eng.traineddata | head -1)"
[[ -n "$eng" ]] || { echo "eng.traineddata not found (install tesseract-ocr-eng)" >&2; exit 1; }
data="$(dirname "$eng")"

rm -rf "$dest"
mkdir -p "$dest/lib" "$dest/tessdata/configs"
cp "$(readlink -f "$program")" "$dest/tesseract"
cp "$eng" "$data/pdf.ttf" "$dest/tessdata/"
cp "$data/configs/pdf" "$dest/tessdata/configs/"

# Left out: glibc and the compiler runtime. Every distribution has them, and
# mixing two copies of either in one process breaks it.
ldd "$dest/tesseract" | awk '$3 ~ /^\// {print $1, $3}' |
  grep -v -E '^(libc|libm|libdl|libpthread|librt|libresolv|libgcc_s|libstdc\+\+)\.so' |
  while read -r name path; do
    cp -L "$path" "$dest/lib/$name"
  done

mkdir -p "$dest/licenses"
for file in "$program" $(ldd "$program" | awk '$3 ~ /^\// {print $3}'); do
  package="$(dpkg -S "$(readlink -f "$file")" 2>/dev/null | head -1 | cut -d: -f1 || true)"
  if [[ -n "$package" && -f "/usr/share/doc/$package/copyright" ]]; then
    cp -L "/usr/share/doc/$package/copyright" "$dest/licenses/$package.txt"
  fi
done

chmod 755 "$dest/tesseract"
patchelf --force-rpath --set-rpath '$ORIGIN/lib' "$dest/tesseract"
for lib in "$dest"/lib/*; do
  chmod 644 "$lib"
  patchelf --force-rpath --set-rpath '$ORIGIN' "$lib"
done

"$dest/tesseract" --version
echo "Tesseract ready: $dest ($(du -sh "$dest" | cut -f1))"
