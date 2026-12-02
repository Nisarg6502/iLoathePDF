/**
 * Compress PDF, in the browser, without touching the text.
 *
 * Text, fonts and vector drawings are left exactly as they are, so the text
 * stays selectable and searchable. The bytes come from where they usually
 * are: photos and scans. Each image is scaled down to the resolution it is
 * actually drawn at (from `drawnImageSizes`) at the chosen DPI and re-encoded
 * as JPEG, but only when that really saves space. Uncompressed streams are
 * deflated, objects the file no longer uses are dropped (old revisions left
 * by incremental saves), and the rest is packed into object streams.
 *
 * If none of that makes the file smaller, the original comes back untouched.
 */
import { EncryptedPDFError, PDFArray, PDFBool, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFRef, PDFStream, decodePDFRawStream, type PDFObject } from "pdf-lib";
import type { Engine } from "./types";
import { tr } from "@iloathepdf/i18n";
import { dropUnreachable } from "@/lib/pdfObjects";
import { drawnImageSizes, type DrawnSize } from "@/lib/pdfImageUse";

/** Images smaller than this are not worth re-encoding. */
const MIN_IMAGE_BYTES = 4096;
/** A re-encoded image replaces the original only if at least this much smaller. */
const KEEP_RATIO = 0.9;
/** Don't resample for a saving of less than 10% in each direction. */
const MIN_SCALE_CHANGE = 0.9;
/** Raw pixel images bigger than this are left alone (canvas memory limits). */
const MAX_RAW_PIXELS = 40_000_000;
/** Uncompressed streams shorter than this are left as they are. */
const MIN_DEFLATE_BYTES = 128;

/** JPEG quality that suits each DPI: a smaller target is a smaller file all round. */
export function jpegQuality(dpi: number): number {
  if (dpi <= 80) return 0.6;
  if (dpi <= 110) return 0.7;
  if (dpi <= 160) return 0.78;
  return 0.85;
}

/** The PDF needs a password, which Compress can't open. */
export class LockedPdfError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LockedPdfError";
  }
}

export interface CompressedPdf {
  bytes: Uint8Array;
  originalBytes: number;
  pageCount: number;
  imagesRecompressed: number;
  /** Nothing made the file smaller, so `bytes` is the original. */
  keptOriginal: boolean;
}

const N = (name: string) => PDFName.of(name);

function numberOf(dict: PDFDict, key: string): number | undefined {
  const v = dict.lookup(N(key));
  return v instanceof PDFNumber ? v.asNumber() : undefined;
}

function filtersOf(dict: PDFDict): string[] | null {
  const f = dict.lookup(N("Filter"));
  if (f === undefined) return [];
  if (f instanceof PDFName) return [f.decodeText()];
  if (f instanceof PDFArray) {
    const names = f.asArray().map((x) => (x instanceof PDFName ? x.decodeText() : null));
    return names.every((x) => x !== null) ? (names as string[]) : null;
  }
  return null;
}

/**
 * How many colour components the image has (1 or 3), and the colour space to
 * write on the re-encoded RGB JPEG: an ICC profile with three components is
 * kept, everything else becomes DeviceRGB. Null for anything else (CMYK,
 * Lab, indexed, separations), which is left alone.
 */
function colourOf(dict: PDFDict, doc: PDFDocument): { components: 1 | 3; space: PDFObject } | null {
  const raw = dict.get(N("ColorSpace"));
  const cs = raw instanceof PDFRef ? doc.context.lookup(raw) : raw;
  const rgb = N("DeviceRGB");
  if (cs instanceof PDFName) {
    const name = cs.decodeText();
    if (name === "DeviceRGB" || name === "RGB") return { components: 3, space: rgb };
    if (name === "DeviceGray" || name === "G") return { components: 1, space: rgb };
    return null;
  }
  if (cs instanceof PDFArray && cs.size() >= 1) {
    const family = cs.lookup(0);
    const name = family instanceof PDFName ? family.decodeText() : "";
    if (name === "CalRGB") return { components: 3, space: rgb };
    if (name === "CalGray") return { components: 1, space: rgb };
    if (name === "ICCBased") {
      const profile = cs.lookup(1);
      const n = profile instanceof PDFStream ? numberOf(profile.dict, "N") : undefined;
      if (n === 3) return { components: 3, space: raw! };
      if (n === 1) return { components: 1, space: rgb };
    }
  }
  return null;
}

async function canvasJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Uint8Array> {
  const blob: Blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Canvas export failed."))), "image/jpeg", quality);
  });
  return new Uint8Array(await blob.arrayBuffer());
}

/** A canvas holding the image's pixels, or null if it can't be decoded here. */
async function decodeImage(
  stream: PDFRawStream,
  filters: string[],
  components: 1 | 3,
  width: number,
  height: number,
  target: { width: number; height: number },
): Promise<CanvasImageSource | null> {
  const dict = stream.dict;
  if (filters.length === 1 && filters[0] === "DCTDecode") {
    const blob = new Blob([stream.contents as BlobPart], { type: "image/jpeg" });
    // Ask the decoder for the final size: a big scan never needs full-size pixels in memory.
    const bitmap = await createImageBitmap(blob, { resizeWidth: target.width, resizeHeight: target.height, resizeQuality: "high" });
    return bitmap;
  }
  const flate = filters.length === 1 && filters[0] === "FlateDecode";
  if (!flate && filters.length > 0) return null;
  if (numberOf(dict, "BitsPerComponent") !== 8) return null;
  const parms = dict.lookup(N("DecodeParms"));
  if (parms instanceof PDFDict && (numberOf(parms, "Predictor") ?? 1) > 1) return null;
  if (width * height > MAX_RAW_PIXELS) return null;

  const raw = flate ? decodePDFRawStream(stream).decode() : stream.contents;
  if (raw.length < width * height * components) return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const pixels = ctx.createImageData(width, height);
  const out = pixels.data;
  for (let p = 0, s = 0; p < out.length; p += 4) {
    if (components === 3) {
      out[p] = raw[s++];
      out[p + 1] = raw[s++];
      out[p + 2] = raw[s++];
    } else {
      out[p] = out[p + 1] = out[p + 2] = raw[s++];
    }
    out[p + 3] = 255;
  }
  ctx.putImageData(pixels, 0, 0);
  return canvas;
}

/** A smaller JPEG version of one image XObject, or null to keep it as it is. */
async function recompressImage(
  doc: PDFDocument,
  stream: PDFRawStream,
  drawn: DrawnSize | undefined,
  dpi: number,
): Promise<PDFRawStream | null> {
  const dict = stream.dict;
  if (stream.contents.length < MIN_IMAGE_BYTES) return null;
  if (dict.lookup(N("ImageMask")) === PDFBool.True) return null;
  // A Decode array or a colour-key mask would mean something else on new pixels.
  if (dict.has(N("Decode")) || dict.lookup(N("Mask")) instanceof PDFArray) return null;
  const width = numberOf(dict, "Width");
  const height = numberOf(dict, "Height");
  if (!width || !height || width < 1 || height < 1) return null;
  const filters = filtersOf(dict);
  const colour = colourOf(dict, doc);
  if (!filters || !colour) return null;

  let scale = 1;
  if (drawn && drawn.width > 0 && drawn.height > 0) {
    // Keep enough pixels for the chosen DPI in both directions.
    scale = Math.min(1, Math.max((drawn.width / 72) * dpi / width, (drawn.height / 72) * dpi / height));
    if (scale > MIN_SCALE_CHANGE) scale = 1;
  }
  const target = { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };

  let source: CanvasImageSource | null;
  try {
    source = await decodeImage(stream, filters, colour.components, width, height, target);
  } catch {
    return null; // The browser couldn't decode it (CMYK JPEG, odd encoding): keep the original.
  }
  if (!source) return null;

  const canvas = document.createElement("canvas");
  canvas.width = target.width;
  canvas.height = target.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, target.width, target.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, target.width, target.height);
  if ("close" in source && typeof source.close === "function") source.close();
  const jpeg = await canvasJpeg(canvas, jpegQuality(dpi));
  if (jpeg.length >= stream.contents.length * KEEP_RATIO) return null;

  const replacement = doc.context.obj({
    Type: "XObject",
    Subtype: "Image",
    Width: target.width,
    Height: target.height,
    ColorSpace: colour.space,
    BitsPerComponent: 8,
    Filter: "DCTDecode",
    Length: jpeg.length,
  });
  // What still applies to the new pixels: transparency, rendering intent,
  // optional-content layer, tagged-PDF link and metadata.
  for (const key of ["SMask", "Mask", "Intent", "OC", "StructParent", "Metadata", "Interpolate"]) {
    const value = dict.get(N(key));
    if (value !== undefined) replacement.set(N(key), value);
  }
  return PDFRawStream.of(replacement, jpeg);
}

/** zlib-compress bytes (what FlateDecode expects), or null where the browser can't. */
async function deflate(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === "undefined") return null;
  const stream = new CompressionStream("deflate");
  const writer = stream.writable.getWriter();
  void writer.write(bytes as BufferSource);
  void writer.close();
  const chunks: Uint8Array[] = [];
  const reader = stream.readable.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

export async function compressPdf(data: ArrayBuffer | Uint8Array, dpi: number): Promise<CompressedPdf> {
  if (!(dpi >= 72 && dpi <= 300)) throw new Error(tr("DPI must be between 72 and 300."));
  const original = data instanceof Uint8Array ? data : new Uint8Array(data);
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(original, { updateMetadata: false, throwOnInvalidObject: false });
  } catch (err) {
    // By message too: a bundle can end up with two copies of pdf-lib, and then instanceof misses.
    if (err instanceof EncryptedPDFError || /\bis encrypted\b/.test(String((err as Error | null)?.message))) throw new LockedPdfError(tr("This PDF is password protected. Unlock it first with Protect & Unlock PDF."));
    throw err;
  }
  const context = doc.context;
  const sizes = drawnImageSizes(doc);

  // Soft masks are images too, but must stay greyscale and lossless enough to cut cleanly.
  const masks = new Set<string>();
  for (const [, obj] of context.enumerateIndirectObjects()) {
    if (obj instanceof PDFStream && obj.dict.lookup(N("Subtype")) === N("Image")) {
      for (const key of ["SMask", "Mask"]) {
        const ref = obj.dict.get(N(key));
        if (ref instanceof PDFRef) masks.add(ref.toString());
      }
    }
  }

  let imagesRecompressed = 0;
  for (const [ref, obj] of context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream) || obj.dict.lookup(N("Subtype")) !== N("Image")) continue;
    if (masks.has(ref.toString())) continue;
    const smaller = await recompressImage(doc, obj, sizes.get(ref.toString()), dpi);
    if (smaller) {
      context.assign(ref, smaller);
      imagesRecompressed += 1;
    }
  }

  dropUnreachable(context);

  for (const [ref, obj] of context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream) || obj.dict.has(N("Filter")) || obj.contents.length < MIN_DEFLATE_BYTES) continue;
    const packed = await deflate(obj.contents);
    if (!packed || packed.length >= obj.contents.length) continue;
    const dict = obj.dict.clone(context);
    dict.set(N("Filter"), N("FlateDecode"));
    dict.delete(N("DecodeParms"));
    dict.set(N("Length"), PDFNumber.of(packed.length));
    context.assign(ref, PDFRawStream.of(dict, packed));
  }

  const pageCount = doc.getPageCount();
  const saved = await doc.save({ useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false });
  if (saved.length >= original.length) {
    return { bytes: original, originalBytes: original.length, pageCount, imagesRecompressed: 0, keptOriginal: true };
  }
  return { bytes: saved, originalBytes: original.length, pageCount, imagesRecompressed, keptOriginal: false };
}

// The options panel compresses the file to show its size; Run then reuses that
// result instead of doing the work twice. One entry per file, for the last DPI.
const lastRun = new WeakMap<File, { dpi: number; result: Promise<CompressedPdf> }>();

function compressFile(file: File, dpi: number): Promise<CompressedPdf> {
  const cached = lastRun.get(file);
  if (cached && cached.dpi === dpi) return cached.result;
  const result = file.arrayBuffer().then((buf) => compressPdf(buf, dpi));
  lastRun.set(file, { dpi, result });
  result.catch(() => {
    if (lastRun.get(file)?.result === result) lastRun.delete(file);
  });
  return result;
}

export interface PdfSizeEstimate {
  /** The size the file comes out at: the panel really compresses it, so this is exact. */
  estimatedBytes: number;
  originalBytes: number;
  pageCount: number;
}

export async function estimateCompressedPdfSize(file: File, dpi: number): Promise<PdfSizeEstimate> {
  const r = await compressFile(file, dpi);
  return { estimatedBytes: r.bytes.length, originalBytes: r.originalBytes, pageCount: r.pageCount };
}

export const compressEngine: Engine = async ({ files, options }) => {
  const file = files[0];
  if (!file) throw new Error(tr("Add a PDF to compress."));

  const dpi = Number(options.dpi ?? 96);
  const r = await compressFile(file, dpi);
  const pct = r.originalBytes > 0 ? Math.round((1 - r.bytes.length / r.originalBytes) * 100) : 0;
  const summary = r.keptOriginal
    ? tr("Already compact: compressing couldn't make this file any smaller, so here is the original.")
    : r.imagesRecompressed > 0
      ? tr("{{percent}}% smaller, text still selectable. {{count}} images recompressed.", { percent: pct, count: r.imagesRecompressed })
      : tr("{{percent}}% smaller, text still selectable. No images needed recompressing.", { percent: pct });

  return {
    files: [
      {
        name: file.name.replace(/\.pdf$/i, "") + "-compressed.pdf",
        blob: new Blob([r.bytes as BlobPart], { type: "application/pdf" }),
      },
    ],
    summary,
    isPreview: false,
  };
};
