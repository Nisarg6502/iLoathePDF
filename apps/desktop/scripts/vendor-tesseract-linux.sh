#!/usr/bin/env bash
# Copy the distribution's Tesseract into vendor/tesseract/, so OCR works on a
# machine that has none, laid out the way the engine expects
# (sidecar/ops/_common.py, pdf_ocr.py):
#
#   vendor/tesseract/tesseract         the program
#   vendor/tesseract/lib/              every library it needs beyond the basics
#   vendor/tesseract/tessdata/         English data, the "pdf" config, pdf.ttf
#
# One library is swapped for a stand-in: libarchive, which lets Tesseract read
# its data from inside a ZIP. Ours is a plain file, and libarchive brings an XML
# parser and 28 MB of Unicode tables (ICU) with it.
#
# Needs: apt-get install tesseract-ocr tesseract-ocr-eng patchelf build-essential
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

# The stand-in has every libarchive function Tesseract calls. archive_read_new
# returning nothing means "cannot read archives", and Tesseract then opens the
# file itself.
libtesseract="$(ldd "$program" | awk '/libtesseract/ {print $3}')"
nm -D --undefined-only "$program" "$libtesseract" | grep -o '\barchive_[a-z0-9_]*' | sort -u |
  while read -r name; do
    case "$name" in
      archive_version_*) echo "const char *$name(void) { return \"no libarchive\"; }" ;;
      *) echo "void *$name(void) { return 0; }" ;;
    esac
  done > "$dest/stand-in.c"
grep -q 'archive_read_new(' "$dest/stand-in.c" || { echo "Tesseract no longer uses libarchive this way: revisit the stand-in" >&2; exit 1; }
gcc -shared -fPIC -Os -s -Wl,-soname,libarchive.so.13 -o "$dest/lib/libarchive.so.13" "$dest/stand-in.c"
rm "$dest/stand-in.c"
libraries="$(LD_LIBRARY_PATH="$dest/lib" ldd "$dest/tesseract" | awk '$3 ~ /^\// {print $1, $3}' | grep -v -F " $dest/")"

# Left out: glibc and the compiler runtime. Every distribution has them, and
# mixing two copies of either in one process breaks it.
grep -v -E '^(libc|libm|libdl|libpthread|librt|libresolv|libgcc_s|libstdc\+\+)\.so' <<< "$libraries" |
  while read -r name path; do
    cp -L "$path" "$dest/lib/$name"
  done

mkdir -p "$dest/licenses"
for file in "$program" $(cut -d' ' -f2 <<< "$libraries"); do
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
if ls "$dest/lib" | grep -E '^lib(icu|xml2)'; then
  echo "something besides libarchive needs these now" >&2
  exit 1
fi
echo "Tesseract ready: $dest ($(du -sh "$dest" | cut -f1))"
