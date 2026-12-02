/**
 * The last resort for making a PDF small: draw every page as a JPEG at
 * `dpi` and build a new PDF from the pictures. Text in the result is no
 * longer selectable, so the Compress tool doesn't do this (see compress.ts).
 * The browser extension's size fitter falls back to it when a form needs a
 * PDF under a limit that shrinking the photos alone can't reach.
 */
import * as pdfjsLib from "pdfjs-dist";
import pdfjsWorker from "pdfjs-dist/build/pdf.worker.mjs?url";
import { PDFDocument } from "pdf-lib";
import { DomCanvasFactory } from "./ocr";
import { tr } from "@iloathepdf/i18n";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

const JPEG_QUALITY = 0.7;
/** Rough per-page container cost (page object, image XObject dict, content stream). */
const PAGE_OVERHEAD_BYTES = 300;

type PdfPage = Awaited<ReturnType<pdfjsLib.PDFDocumentProxy["getPage"]>>;

async function renderPageJpeg(page: PdfPage, dpi: number): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  const viewport = page.getViewport({ scale: dpi / 72 });
  const canvas = document.createElement("canvas");
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D context unavailable.");
  await page.render({ canvasContext: context, viewport, canvas }).promise;
  const jpegBlob: Blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Canvas export failed."))), "image/jpeg", JPEG_QUALITY);
  });
  return { bytes: new Uint8Array(await jpegBlob.arrayBuffer()), width: viewport.width, height: viewport.height };
}

function checkDpi(dpi: number) {
  if (!(dpi >= 72 && dpi <= 300)) throw new Error(tr("DPI must be between 72 and 300."));
}

export interface RasterSizeEstimate {
  estimatedBytes: number;
  pageCount: number;
  sampledPages: number;
}

/**
 * Estimates the rasterized size at `dpi` by really rendering up to
 * `maxSamplePages` evenly spaced pages and scaling the average to the whole
 * document. Only an estimate: page content varies.
 */
export async function estimateRasterizedPdfSize(file: File, dpi: number, maxSamplePages = 3): Promise<RasterSizeEstimate> {
  checkDpi(dpi);
  // The same DomCanvasFactory workaround as ocr.ts, for jsdom under Vitest; a no-op in a browser.
  const loadingTask = pdfjsLib.getDocument({ data: await file.arrayBuffer(), CanvasFactory: DomCanvasFactory });
  const doc = await loadingTask.promise;
  try {
    const pageCount = doc.numPages;
    const n = Math.min(maxSamplePages, pageCount);
    const picks = Array.from({ length: n }, (_, i) => (n === 1 ? 1 : 1 + Math.round((i * (pageCount - 1)) / (n - 1))));
    let total = 0;
    for (const pageNum of picks) {
      const jpeg = await renderPageJpeg(await doc.getPage(pageNum), dpi);
      total += jpeg.bytes.byteLength + PAGE_OVERHEAD_BYTES;
    }
    return { estimatedBytes: Math.round((total / n) * pageCount), pageCount, sampledPages: n };
  } finally {
    await loadingTask.destroy();
  }
}

/** Every page of `file` redrawn as a JPEG at `dpi`, in a new PDF. */
export async function rasterizePdf(file: File, dpi: number): Promise<Blob> {
  checkDpi(dpi);
  const loadingTask = pdfjsLib.getDocument({ data: await file.arrayBuffer(), CanvasFactory: DomCanvasFactory });
  const srcDoc = await loadingTask.promise;
  const out = await PDFDocument.create();
  try {
    for (let pageNum = 1; pageNum <= srcDoc.numPages; pageNum++) {
      const jpeg = await renderPageJpeg(await srcDoc.getPage(pageNum), dpi);
      const image = await out.embedJpg(jpeg.bytes);
      const outPage = out.addPage([jpeg.width, jpeg.height]);
      outPage.drawImage(image, { x: 0, y: 0, width: jpeg.width, height: jpeg.height });
    }
  } finally {
    await loadingTask.destroy();
  }
  return new Blob([(await out.save()) as BlobPart], { type: "application/pdf" });
}
