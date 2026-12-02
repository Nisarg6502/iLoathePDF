import * as pdfjsLib from "pdfjs-dist";
import pdfjsWorker from "pdfjs-dist/build/pdf.worker.mjs?url";
import { EncryptedPDFError, PDFDocument } from "pdf-lib";
import type { Engine } from "./types";
import { DomCanvasFactory } from "./ocr";
import { tr } from "@iloathepdf/i18n";
import { dropUnreachable } from "@/lib/pdfObjects";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

/**
 * Repair PDF in the browser, in two passes like the desktop engine:
 *
 *  1. pdf-lib reads a file object by object from the front instead of
 *     trusting its cross-reference table, and finds the catalog itself when
 *     the trailer is gone. So a broken or missing index, a truncated end or
 *     a bad startxref offset don't stop it. Saving writes a fresh index,
 *     keeping text, fonts, forms and links exactly as they were.
 *  2. When pdf-lib can't make sense of it, pdf.js (the most forgiving reader
 *     there is) draws every page it can and those pages become a new PDF.
 *     That keeps how the pages look but not selectable text.
 */

const FALLBACK_DPI = 150;
const FALLBACK_JPEG_QUALITY = 0.85;

const latin1 = (bytes: Uint8Array) => new TextDecoder("latin1").decode(bytes);

/** Signs of damage the file's own structure gives away, checked before any repair. */
export function findDamage(bytes: Uint8Array): string[] {
  const problems: string[] = [];
  if (!latin1(bytes.subarray(0, 1024)).includes("%PDF-")) problems.push("header");
  const tail = latin1(bytes.subarray(Math.max(0, bytes.length - 2048)));
  if (!tail.includes("%%EOF")) problems.push("truncated");
  const match = /startxref\s+(\d+)/g;
  let last: RegExpExecArray | null = null;
  for (let m = match.exec(tail); m; m = match.exec(tail)) last = m;
  if (!last) {
    problems.push("index");
  } else {
    const offset = Number(last[1]);
    const at = offset < bytes.length ? latin1(bytes.subarray(offset, offset + 32)) : "";
    if (!/^\s*(xref|\d+\s+\d+\s+obj)/.test(at)) problems.push("index");
  }
  return problems;
}

async function rebuildWithPdfLib(bytes: Uint8Array): Promise<{ bytes: Uint8Array; pages: number }> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: false });
  const pages = doc.getPages().length;
  if (pages === 0) throw new Error("no pages");
  dropUnreachable(doc.context);
  const out = await doc.save({ updateFieldAppearances: false });
  // A rebuild that can't be read back is not a repair.
  const check = await PDFDocument.load(out, { updateMetadata: false });
  if (check.getPageCount() !== pages) throw new Error("rebuilt file lost pages");
  return { bytes: out, pages };
}

async function redrawWithPdfJs(bytes: Uint8Array, onProgress?: (f: number) => void): Promise<{ bytes: Uint8Array; pages: number; skipped: number }> {
  const loadingTask = pdfjsLib.getDocument({ data: bytes.slice(), CanvasFactory: DomCanvasFactory, stopAtErrors: false });
  const src = await loadingTask.promise;
  const out = await PDFDocument.create();
  let skipped = 0;
  try {
    for (let n = 1; n <= src.numPages; n++) {
      try {
        const page = await src.getPage(n);
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: FALLBACK_DPI / 72 });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Canvas 2D context unavailable.");
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: context, viewport, canvas }).promise;
        const blob: Blob = await new Promise((resolve, reject) =>
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Canvas export failed."))), "image/jpeg", FALLBACK_JPEG_QUALITY),
        );
        const image = await out.embedJpg(new Uint8Array(await blob.arrayBuffer()));
        out.addPage([base.width, base.height]).drawImage(image, { x: 0, y: 0, width: base.width, height: base.height });
      } catch {
        skipped += 1;
      }
      onProgress?.(n / src.numPages);
    }
  } finally {
    await loadingTask.destroy();
  }
  if (out.getPageCount() === 0) throw new Error("nothing readable");
  return { bytes: await out.save(), pages: out.getPageCount(), skipped };
}

export const repairEngine: Engine = async ({ files, onProgress }) => {
  const file = files[0];
  if (!file) throw new Error(tr("Add a PDF to repair."));
  const original = new Uint8Array(await file.arrayBuffer());
  const damage = findDamage(original);

  let bytes: Uint8Array;
  let summary: string;
  try {
    const rebuilt = await rebuildWithPdfLib(original);
    bytes = rebuilt.bytes;
    const pages = tr("{{count}} pages", { count: rebuilt.pages });
    summary =
      damage.length === 0
        ? tr("No damage found. Saved a freshly rebuilt copy ({{pages}}).", { pages })
        : tr("Repaired the damaged file and rebuilt it ({{pages}}).", { pages });
  } catch (err) {
    if (err instanceof EncryptedPDFError) throw new Error(tr("This PDF is password protected. Unlock it first with Protect & Unlock PDF."));
    try {
      const redrawn = await redrawWithPdfJs(original, onProgress);
      bytes = redrawn.bytes;
      const pages = tr("{{count}} pages", { count: redrawn.pages });
      summary =
        redrawn.skipped > 0
          ? tr("Redrew the {{pages}} that could be read as pictures; {{count}} could not be recovered. Text in the result can't be selected.", { pages, count: redrawn.skipped })
          : tr("Redrew all {{pages}} as pictures, the only way this file could be read. Text in the result can't be selected.", { pages });
    } catch (second) {
      if (second instanceof Error && second.name === "PasswordException") {
        throw new Error(tr("This PDF is password protected. Unlock it first with Protect & Unlock PDF."));
      }
      throw new Error(tr("This file is too badly damaged to rebuild: no page in it could be read."));
    }
  }

  return {
    files: [
      {
        name: file.name.replace(/\.pdf$/i, "") + "-repaired.pdf",
        blob: new Blob([bytes as BlobPart], { type: "application/pdf" }),
      },
    ],
    summary,
    isPreview: false,
  };
};
