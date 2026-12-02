/**
 * Removes the metadata segments from a JPEG without touching the picture:
 * EXIF and XMP (APP1), Photoshop/IPTC (APP13) and comments (COM). Camera
 * make, dates and GPS location live there. The compressed image data is
 * copied byte for byte, so nothing is re-encoded.
 *
 * Same rules as the desktop engine (sidecar/ops/pdf_clean.py strip_jpeg).
 */
export interface StrippedJpeg {
  bytes: Uint8Array;
  removed: boolean;
  /** An EXIF block with a GPS section was among what went. */
  hadLocation: boolean;
}

const APP1 = 0xe1;
const APP13 = 0xed;
const COM = 0xfe;

function exifHasGps(bytes: Uint8Array, start: number, end: number): boolean {
  if (end - start < 8) return false;
  const little = bytes[start] === 0x49 && bytes[start + 1] === 0x49; // "II"
  const big = bytes[start] === 0x4d && bytes[start + 1] === 0x4d; // "MM"
  if (!little && !big) return false;
  const u16 = (o: number) => (little ? bytes[o] | (bytes[o + 1] << 8) : (bytes[o] << 8) | bytes[o + 1]);
  const u32 = (o: number) =>
    little
      ? (bytes[o] | (bytes[o + 1] << 8) | (bytes[o + 2] << 16) | (bytes[o + 3] << 24)) >>> 0
      : ((bytes[o] << 24) | (bytes[o + 1] << 16) | (bytes[o + 2] << 8) | bytes[o + 3]) >>> 0;
  const ifd = start + u32(start + 4);
  if (ifd + 2 > end) return false;
  const count = u16(ifd);
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12;
    if (entry + 12 > end) break;
    if (u16(entry) === 0x8825) return true; // GPSInfo
  }
  return false;
}

function isExif(bytes: Uint8Array, at: number): boolean {
  // "Exif\0\0"
  return bytes[at] === 0x45 && bytes[at + 1] === 0x78 && bytes[at + 2] === 0x69 && bytes[at + 3] === 0x66 && bytes[at + 4] === 0 && bytes[at + 5] === 0;
}

export function stripJpegMetadata(bytes: Uint8Array): StrippedJpeg {
  const untouched = { bytes, removed: false, hadLocation: false };
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return untouched;

  const keep: Uint8Array[] = [bytes.subarray(0, 2)];
  let pos = 2;
  let removed = false;
  let hadLocation = false;
  while (pos + 4 <= bytes.length) {
    if (bytes[pos] !== 0xff) return untouched;
    const marker = bytes[pos + 1];
    if (marker === 0xff) {
      pos += 1; // fill byte
      continue;
    }
    if (marker === 0xda || marker === 0xd9) {
      // Start of scan or end of image: the rest is picture data, copied as is.
      keep.push(bytes.subarray(pos));
      if (!removed) return untouched;
      const total = keep.reduce((n, part) => n + part.length, 0);
      const out = new Uint8Array(total);
      let at = 0;
      for (const part of keep) {
        out.set(part, at);
        at += part.length;
      }
      return { bytes: out, removed, hadLocation };
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      keep.push(bytes.subarray(pos, pos + 2));
      pos += 2;
      continue;
    }
    const length = (bytes[pos + 2] << 8) | bytes[pos + 3];
    const end = pos + 2 + length;
    if (length < 2 || end > bytes.length) return untouched;
    if (marker === APP1 || marker === APP13 || marker === COM) {
      removed = true;
      if (marker === APP1 && isExif(bytes, pos + 4) && exifHasGps(bytes, pos + 10, end)) hadLocation = true;
    } else {
      keep.push(bytes.subarray(pos, end));
    }
    pos = end;
  }
  return untouched;
}
