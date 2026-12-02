import { describe, it, expect } from "vitest";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFString } from "pdf-lib";
import { removeHiddenDataEngine } from "./removeHiddenData";
import { findDamage, repairEngine } from "./repair";
import { stripJpegMetadata } from "@/lib/jpegMetadata";
import { countEarlierVersions } from "@/lib/pdfObjects";
import { makeTestPdf } from "./testHelpers";

const pdfFile = (bytes: Uint8Array, name = "in.pdf") => new File([bytes as BlobPart], name, { type: "application/pdf" });
const ascii = (s: string) => new TextEncoder().encode(s);
const text = (bytes: Uint8Array) => new TextDecoder("latin1").decode(bytes);
const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

/** A real JPEG from the test canvas, with an EXIF block (camera make + GPS IFD) and a comment spliced in. */
async function jpegWithGps(): Promise<Uint8Array> {
  const canvas = document.createElement("canvas");
  canvas.width = 16;
  canvas.height = 12;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#3366ff";
  ctx.fillRect(0, 0, 16, 12);
  const blob: Blob = await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob"))), "image/jpeg", 0.9));
  const jpeg = new Uint8Array(await blob.arrayBuffer());

  // Big-endian TIFF: IFD0 with Make (ASCII, inline-able only if <=4 bytes, so point past the IFD) and GPSInfo.
  const make = ascii("PhoneMaker\0");
  const tiff = new Uint8Array(8 + 2 + 2 * 12 + 4 + make.length);
  const v = new DataView(tiff.buffer);
  tiff.set(ascii("MM\0*"), 0);
  v.setUint32(4, 8);
  v.setUint16(8, 2);
  v.setUint16(10, 0x010f); v.setUint16(12, 2); v.setUint32(14, make.length); v.setUint32(18, 8 + 2 + 24 + 4);
  v.setUint16(22, 0x8825); v.setUint16(24, 4); v.setUint32(26, 1); v.setUint32(30, 0);
  v.setUint32(34, 0);
  tiff.set(make, 38);
  const exif = new Uint8Array([...ascii("Exif\0\0"), ...tiff]);
  const app1 = new Uint8Array([0xff, 0xe1, (exif.length + 2) >> 8, (exif.length + 2) & 0xff, ...exif]);
  const comment = ascii("secret comment");
  const com = new Uint8Array([0xff, 0xfe, (comment.length + 2) >> 8, (comment.length + 2) & 0xff, ...comment]);
  return new Uint8Array([...jpeg.subarray(0, 2), ...app1, ...com, ...jpeg.subarray(2)]);
}

async function dirtyPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([200, 300]);
  page.drawText("Visible text", { x: 20, y: 250, size: 12 });
  doc.setAuthor("Jane Doe");
  doc.setCreator("Secret App 3");
  doc.setProducer("Secret Producer");
  doc.catalog.set(PDFName.of("Metadata"), doc.context.register(doc.context.flateStream("<x:xmpmeta>author Jane</x:xmpmeta>", { Type: "Metadata", Subtype: "XML" })));
  // A data: URI string, because jsdom's Uint8Array fails pdf-lib's type check.
  await doc.attach("data:text/csv;base64," + btoa("payroll data"), "payroll.csv", { mimeType: "text/csv" });
  doc.addJavaScript("init", "app.alert('hi')");
  doc.catalog.set(PDFName.of("OpenAction"), doc.context.obj({ S: "JavaScript", JS: PDFString.of("this.submitForm('http://x')") }));
  page.node.set(PDFName.of("PieceInfo"), doc.context.obj({ Illustrator: { Private: {} } }));

  const webLink = doc.context.register(doc.context.obj({ Type: "Annot", Subtype: "Link", Rect: [0, 0, 50, 50], A: { S: "URI", URI: PDFString.of("https://example.com") } }));
  const launchLink = doc.context.register(doc.context.obj({ Type: "Annot", Subtype: "Link", Rect: [60, 0, 110, 50], A: { S: "Launch", F: PDFString.of("cmd.exe") } }));
  page.node.set(PDFName.of("Annots"), doc.context.obj([webLink, launchLink]));

  const photo = await doc.embedJpg(await jpegWithGps());
  page.drawImage(photo, { x: 20, y: 20, width: 32, height: 24 });
  return doc.save({ useObjectStreams: false });
}

/** Saves an edit on top the way Acrobat does, leaving the old bytes in the file. */
function appendIncrementalUpdate(bytes: Uint8Array): Uint8Array {
  const raw = text(bytes);
  const size = Number(/\/Size (\d+)/.exec(raw.slice(raw.lastIndexOf("trailer")))![1]);
  const root = /\/Root (\d+ \d+ R)/.exec(raw.slice(raw.lastIndexOf("trailer")))![1];
  const prev = Number([...raw.matchAll(/startxref\s+(\d+)/g)].pop()![1]);
  const objOffset = bytes.length;
  const body = `${size} 0 obj\n<< /Author (Edited) >>\nendobj\n`;
  const xrefOffset = objOffset + body.length;
  const tail = `xref\n${size} 1\n${String(objOffset).padStart(10, "0")} 00000 n \ntrailer\n<< /Size ${size + 1} /Root ${root} /Info ${size} 0 R /Prev ${prev} >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return new Uint8Array([...bytes, ...ascii(body + tail)]);
}

describe("stripJpegMetadata", () => {
  it("drops EXIF and comments, notices GPS, and keeps the picture", async () => {
    const jpeg = await jpegWithGps();
    const r = stripJpegMetadata(jpeg);
    expect(r.removed).toBe(true);
    expect(r.hadLocation).toBe(true);
    expect(text(r.bytes)).not.toContain("PhoneMaker");
    expect(text(r.bytes)).not.toContain("secret comment");
    expect(r.bytes.length).toBeLessThan(jpeg.length);
    // The compressed image data after the headers is byte for byte the same.
    expect(text(r.bytes).slice(-200)).toBe(text(jpeg).slice(-200));
  });

  it("leaves anything that is not a JPEG alone", () => {
    const junk = ascii("not a jpeg");
    expect(stripJpegMetadata(junk)).toEqual({ bytes: junk, removed: false, hadLocation: false });
  });
});

describe("removeHiddenDataEngine", () => {
  it("removes every kind of hidden data and keeps what is visible", async () => {
    const result = await removeHiddenDataEngine({ files: [pdfFile(await dirtyPdf(), "report.pdf")], options: {} });
    expect(result.files[0].name).toBe("report-clean.pdf");
    expect(result.summary).toMatch(/^Removed: author, app and date details, 1 XMP metadata block, 1 attached file, 3 scripts and automatic actions, 1 hidden preview or app-data block, camera details from 1 photo, with its GPS location\.$/);

    const out = await bytesOf(result.files[0].blob);
    for (const secret of ["Jane Doe", "Secret App", "Secret Producer", "payroll", "app.alert", "submitForm", "cmd.exe", "PhoneMaker", "secret comment", "Illustrator", "xmpmeta"]) {
      expect(text(out), secret).not.toContain(secret);
    }
    const doc = await PDFDocument.load(out, { updateMetadata: false });
    expect(doc.getAuthor()).toBeUndefined();
    expect(doc.getProducer()).toBeUndefined();
    expect(doc.catalog.has(PDFName.of("OpenAction"))).toBe(false);
    const annots = doc.getPage(0).node.lookup(PDFName.of("Annots"), PDFArray);
    expect(annots.size()).toBe(2);
    const web = annots.lookup(0, PDFDict).lookup(PDFName.of("A"), PDFDict);
    expect(web.lookup(PDFName.of("URI"), PDFString).decodeText()).toBe("https://example.com");
    expect(annots.lookup(1, PDFDict).has(PDFName.of("A"))).toBe(false);
    // The photo is still there, still a JPEG.
    const images = doc.context
      .enumerateIndirectObjects()
      .map(([, o]) => o)
      .filter((o): o is PDFRawStream => o instanceof PDFRawStream && o.dict.get(PDFName.of("Subtype")) === PDFName.of("Image"));
    expect(images).toHaveLength(1);
    expect(images[0].contents[0]).toBe(0xff);
    expect(images[0].contents[1]).toBe(0xd8);
  });

  it("drops earlier versions an incremental save left behind", async () => {
    const withEdit = appendIncrementalUpdate(await dirtyPdf());
    expect(countEarlierVersions(withEdit)).toBe(1);
    const result = await removeHiddenDataEngine({ files: [pdfFile(withEdit)], options: {} });
    expect(result.summary).toContain("1 earlier version of the file");
    const out = text(await bytesOf(result.files[0].blob));
    expect(out).not.toContain("Jane Doe");
    expect(out).not.toContain("Edited");
    expect(out.match(/%%EOF/g)).toHaveLength(1);
  });

  it("says so when there was nothing to remove", async () => {
    const plain = await PDFDocument.create();
    plain.addPage();
    const bytes = await plain.save();
    // pdf-lib stamps its own producer on create; strip it so the file is truly plain.
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    doc.context.trailerInfo.Info = undefined;
    const result = await removeHiddenDataEngine({ files: [pdfFile(await doc.save())], options: {} });
    expect(result.summary).toBe("No hidden data found. Saved a fresh copy anyway.");
  });
});

describe("repairEngine", () => {
  it("finds no damage in a healthy file", async () => {
    const bytes = await makeTestPdf(2);
    expect(findDamage(bytes)).toEqual([]);
    const result = await repairEngine({ files: [pdfFile(bytes, "ok.pdf")], options: {} });
    expect(result.files[0].name).toBe("ok-repaired.pdf");
    expect(result.summary).toBe("No damage found. Saved a freshly rebuilt copy (2 pages).");
  });

  it("rebuilds a file whose index points to the wrong place", async () => {
    const doc = await PDFDocument.load(await makeTestPdf(3));
    const raw = text(await doc.save({ useObjectStreams: false })).replace(/startxref\s+\d+/, "startxref\n999999").replace("xref", "xxxx");
    const broken = Uint8Array.from(raw, (c) => c.charCodeAt(0));
    expect(findDamage(broken)).toContain("index");

    const result = await repairEngine({ files: [pdfFile(broken)], options: {} });
    expect(result.summary).toBe("Repaired the damaged file and rebuilt it (3 pages).");
    const fixed = await bytesOf(result.files[0].blob);
    expect(findDamage(fixed)).toEqual([]);
    expect((await PDFDocument.load(fixed)).getPageCount()).toBe(3);
  });

  it("rebuilds a file cut off before its end", async () => {
    const doc = await PDFDocument.load(await makeTestPdf(2));
    const full = await doc.save({ useObjectStreams: false });
    const cut = full.subarray(0, text(full).lastIndexOf("xref"));
    expect(findDamage(cut)).toEqual(expect.arrayContaining(["truncated", "index"]));
    const result = await repairEngine({ files: [pdfFile(cut)], options: {} });
    expect(result.summary).toBe("Repaired the damaged file and rebuilt it (2 pages).");
    expect((await PDFDocument.load(await bytesOf(result.files[0].blob))).getPageCount()).toBe(2);
  });

  it("gives up cleanly on something that is not a PDF", async () => {
    await expect(repairEngine({ files: [pdfFile(ascii("%PDF-1.7\nthis is not a pdf at all\n"))], options: {} })).rejects.toThrow(
      "This file is too badly damaged to rebuild: no page in it could be read.",
    );
  });
});
