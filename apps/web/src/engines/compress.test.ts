import { describe, it, expect } from "vitest";
import { PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFRef, StandardFonts } from "pdf-lib";
import * as pdfjsLib from "pdfjs-dist";
import { compressEngine, compressPdf, estimateCompressedPdfSize } from "./compress";
import { drawnImageSizes } from "@/lib/pdfImageUse";
import { makeTestPdf } from "./testHelpers";

/** Random pixels: the worst case for JPEG, so sizes really move. */
async function noisyImage(width: number, height: number, type: "image/jpeg" | "image/png", alpha = false): Promise<Uint8Array> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(width, height);
  let seed = 4242;
  for (let i = 0; i < img.data.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    img.data[i] = seed & 255;
    img.data[i + 1] = (seed >> 8) & 255;
    img.data[i + 2] = (seed >> 16) & 255;
    img.data[i + 3] = alpha ? (i / 4) % 256 : 255;
  }
  ctx.putImageData(img, 0, 0);
  const blob: Blob = await new Promise((resolve) => canvas.toBlob((b) => resolve(b!), type, 0.95));
  return new Uint8Array(await blob.arrayBuffer());
}

/** A page of real text with a photo drawn on it at `drawn` points wide. */
async function photoPdf(image: Uint8Array, kind: "jpg" | "png", drawn: [number, number]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText("Quarterly report, keep me selectable", { x: 40, y: 800, size: 14, font });
  const embedded = kind === "jpg" ? await doc.embedJpg(image) : await doc.embedPng(image);
  page.drawImage(embedded, { x: 40, y: 400, width: drawn[0], height: drawn[1] });
  return doc.save();
}

async function pageText(bytes: Uint8Array): Promise<string> {
  const task = pdfjsLib.getDocument({ data: bytes.slice() });
  const doc = await task.promise;
  try {
    const content = await (await doc.getPage(1)).getTextContent();
    return content.items.map((i) => ("str" in i ? i.str : "")).join(" ");
  } finally {
    await task.destroy();
  }
}

async function images(bytes: Uint8Array): Promise<{ width: number; height: number; filter: string; smask: boolean }[]> {
  const doc = await PDFDocument.load(bytes);
  const out = [];
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (obj instanceof PDFRawStream && obj.dict.lookup(PDFName.of("Subtype")) === PDFName.of("Image")) {
      const isMask = [...doc.context.enumerateIndirectObjects()].some(
        ([, o]) => o instanceof PDFRawStream && o.dict.get(PDFName.of("SMask")) instanceof PDFRef && doc.context.lookup(o.dict.get(PDFName.of("SMask")) as PDFRef) === obj,
      );
      if (isMask) continue;
      out.push({
        width: (obj.dict.lookup(PDFName.of("Width")) as PDFNumber).asNumber(),
        height: (obj.dict.lookup(PDFName.of("Height")) as PDFNumber).asNumber(),
        filter: String(obj.dict.lookup(PDFName.of("Filter"))),
        smask: obj.dict.has(PDFName.of("SMask")),
      });
    }
  }
  return out;
}

const asFile = (bytes: Uint8Array, name = "in.pdf") => new File([bytes as BlobPart], name, { type: "application/pdf" });

describe("compressPdf", () => {
  it("scales a big photo down to the size it is drawn at, and keeps the text", async () => {
    const pdf = await photoPdf(await noisyImage(1200, 900, "image/jpeg"), "jpg", [300, 225]);

    const r = await compressPdf(pdf, 96);

    expect(r.keptOriginal).toBe(false);
    expect(r.imagesRecompressed).toBe(1);
    expect(r.bytes.length).toBeLessThan(pdf.length * 0.5);
    // 300 x 225 points at 96 DPI is 400 x 300 pixels.
    expect(await images(r.bytes)).toEqual([{ width: 400, height: 300, filter: "/DCTDecode", smask: false }]);
    expect(await pageText(r.bytes)).toContain("Quarterly report, keep me selectable");
  });

  it("keeps more pixels at a higher DPI", async () => {
    const pdf = await photoPdf(await noisyImage(1200, 900, "image/jpeg"), "jpg", [300, 225]);
    const low = await compressPdf(pdf, 72);
    const high = await compressPdf(pdf, 200);
    expect((await images(low.bytes))[0].width).toBe(300);
    expect((await images(high.bytes))[0].width).toBeGreaterThan(800);
    expect(high.bytes.length).toBeGreaterThan(low.bytes.length);
  });

  it("re-encodes a lossless photo as JPEG and keeps its transparency", async () => {
    const pdf = await photoPdf(await noisyImage(600, 400, "image/png", true), "png", [450, 300]);

    const r = await compressPdf(pdf, 96);

    expect(r.imagesRecompressed).toBe(1);
    const [img] = await images(r.bytes);
    expect(img.filter).toBe("/DCTDecode");
    expect(img.smask).toBe(true);
    expect(r.bytes.length).toBeLessThan(pdf.length);
  });

  it("gives the original back when nothing makes it smaller", async () => {
    const pdf = await makeTestPdf(2);
    const r = await compressPdf(pdf, 96);
    expect(r.keptOriginal).toBe(true);
    expect(r.bytes).toBe(pdf);
  });

  it("drops images and other objects nothing uses any more", async () => {
    // Like a file whose picture was deleted in an editor that only appends
    // changes: the image is still in the file, but no page uses it.
    const doc = await PDFDocument.create();
    const page = doc.addPage([400, 400]);
    const old = await doc.embedJpg(await noisyImage(300, 300, "image/jpeg"));
    const unused = old.ref;
    page.drawText("Still here", { x: 20, y: 360, size: 12, font: await doc.embedFont(StandardFonts.Helvetica) });
    const bytes = await doc.save();
    expect(doc.context.lookup(unused)).toBeDefined();

    const r = await compressPdf(bytes, 150);

    expect(r.keptOriginal).toBe(false);
    expect(await images(r.bytes)).toEqual([]);
    expect(await pageText(r.bytes)).toContain("Still here");
  });

  it("rejects a DPI outside 72-300", async () => {
    await expect(compressPdf(await makeTestPdf(1), 30)).rejects.toThrow(/DPI/);
  });
});

describe("drawnImageSizes", () => {
  it("follows the transform, saved states and form XObjects", async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([600, 800]);
    const image = await doc.embedJpg(await noisyImage(50, 50, "image/jpeg"));
    page.drawImage(image, { x: 10, y: 10, width: 100, height: 40 });
    // The same image, drawn bigger inside a form scaled by 2.
    const form = doc.context.register(
      doc.context.flateStream("q 150 0 0 60 0 0 cm /Im0 Do Q", {
        Type: "XObject",
        Subtype: "Form",
        BBox: [0, 0, 400, 400],
        Matrix: [2, 0, 0, 2, 0, 0],
        Resources: { XObject: { Im0: image.ref } },
      }),
    );
    page.node.setXObject(PDFName.of("Fm"), form);
    const content = doc.context.flateStream("q /Fm Do Q");
    const ref = doc.context.register(content);
    page.node.addContentStream(ref);

    const sizes = drawnImageSizes(await PDFDocument.load(await doc.save()));
    const size = sizes.get(image.ref.toString())!;
    expect(size.width).toBeCloseTo(300);
    expect(size.height).toBeCloseTo(120);
  });
});

describe("compressEngine", () => {
  it("names the output, says how much it saved, and is no longer a preview", async () => {
    const pdf = await photoPdf(await noisyImage(1200, 900, "image/jpeg"), "jpg", [300, 225]);
    const result = await compressEngine({ files: [asFile(pdf, "report.pdf")], options: { dpi: 96 } });

    expect(result.isPreview).toBe(false);
    expect(result.files[0].name).toBe("report-compressed.pdf");
    expect(result.summary).toMatch(/^\d+% smaller, text still selectable\. 1 image recompressed\.$/);
  });

  it("says so when the file is already compact", async () => {
    const result = await compressEngine({ files: [asFile(await makeTestPdf(1))], options: { dpi: 96 } });
    expect(result.summary).toMatch(/Already compact/);
  });

  it("matches the size the options panel showed", async () => {
    const file = asFile(await photoPdf(await noisyImage(800, 600, "image/jpeg"), "jpg", [200, 150]));
    const est = await estimateCompressedPdfSize(file, 120);
    const real = await compressEngine({ files: [file], options: { dpi: 120 } });
    expect(est.pageCount).toBe(1);
    expect(est.originalBytes).toBe(file.size);
    expect(est.estimatedBytes).toBe(real.files[0].blob.size);
  });
});
