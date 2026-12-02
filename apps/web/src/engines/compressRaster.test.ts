import { describe, it, expect } from "vitest";
import { PDFDocument } from "pdf-lib";
import { estimateRasterizedPdfSize, rasterizePdf } from "./compressRaster";
import { makeTestPdf } from "./testHelpers";

const asFile = (bytes: Uint8Array) => new File([bytes as BlobPart], "in.pdf", { type: "application/pdf" });

describe("rasterizePdf", () => {
  it("redraws every page", async () => {
    const out = await rasterizePdf(asFile(await makeTestPdf(3)), 96);
    expect((await PDFDocument.load(await out.arrayBuffer())).getPageCount()).toBe(3);
  });

  it("rejects a DPI outside 72-300", async () => {
    await expect(rasterizePdf(asFile(await makeTestPdf(1)), 30)).rejects.toThrow();
  });
});

describe("estimateRasterizedPdfSize", () => {
  it("lands close to the real size", async () => {
    const file = asFile(await makeTestPdf(3));
    const est = await estimateRasterizedPdfSize(file, 96);
    const real = await rasterizePdf(file, 96);
    expect(est).toMatchObject({ pageCount: 3, sampledPages: 3 });
    expect(est.estimatedBytes).toBeGreaterThan(real.size * 0.5);
    expect(est.estimatedBytes).toBeLessThan(real.size * 1.5);
  });

  it("estimates a bigger result at a higher DPI", async () => {
    const file = asFile(await makeTestPdf(2));
    expect((await estimateRasterizedPdfSize(file, 300)).estimatedBytes).toBeGreaterThan((await estimateRasterizedPdfSize(file, 72)).estimatedBytes);
  });

  it("samples at most the requested number of pages", async () => {
    const est = await estimateRasterizedPdfSize(asFile(await makeTestPdf(6)), 96, 2);
    expect(est).toMatchObject({ sampledPages: 2, pageCount: 6 });
  });
});
