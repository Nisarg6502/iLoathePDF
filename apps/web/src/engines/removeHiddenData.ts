import { EncryptedPDFError, PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFRef, PDFStream, type PDFObject } from "pdf-lib";
import type { Engine } from "./types";
import { tr } from "@iloathepdf/i18n";
import { stripJpegMetadata } from "@/lib/jpegMetadata";
import { countEarlierVersions, dropUnreachable } from "@/lib/pdfObjects";

/**
 * Remove hidden data: everything a PDF carries that nobody sees on the page.
 * Same rules as the desktop engine (sidecar/ops/pdf_clean.py):
 *
 *  - the document information dictionary (author, title, app, dates) and
 *    every XMP metadata stream;
 *  - attached files;
 *  - JavaScript and actions that run or send something on their own;
 *  - app private data (/PieceInfo), page thumbnails, web-capture info;
 *  - EXIF, XMP and Photoshop segments in JPEG photos (GPS location included),
 *    without re-encoding the picture;
 *  - earlier versions of the file left behind by incremental saves.
 *
 * Page content, web and in-document links, bookmarks, form fields and
 * comments all stay.
 */

export interface HiddenDataFound {
  info: boolean;
  xmp: number;
  attachments: number;
  scripts: number;
  appData: number;
  thumbnails: number;
  photos: number;
  photosWithLocation: number;
  earlierVersions: number;
}

const SAFE_ACTIONS = new Set(["GoTo", "GoToR", "GoToE", "URI", "Named", "Thread", "SetOCGState", "Trans", "GoTo3DView", "Hide"]);
const DROP_KEYS = ["Metadata", "PieceInfo", "LastModified", "Thumb", "AA"].map((k) => PDFName.of(k));

function asDict(obj: PDFObject | undefined): PDFDict | undefined {
  if (obj instanceof PDFDict) return obj;
  if (obj instanceof PDFStream) return obj.dict;
  return undefined;
}

function actionIsRisky(doc: PDFDocument, value: PDFObject | undefined, seen = new Set<PDFObject>()): boolean {
  const obj = value instanceof PDFRef ? doc.context.lookup(value) : value;
  if (!obj || seen.has(obj)) return false;
  seen.add(obj);
  if (obj instanceof PDFArray) return obj.asArray().some((a) => actionIsRisky(doc, a, seen));
  const dict = asDict(obj);
  if (!dict) return false;
  const kind = dict.lookupMaybe(PDFName.of("S"), PDFName)?.decodeText();
  if (kind && !SAFE_ACTIONS.has(kind)) return true;
  return actionIsRisky(doc, dict.get(PDFName.of("Next")), seen);
}

function nameTreeCount(doc: PDFDocument, node: PDFObject | undefined, depth = 0): number {
  const dict = asDict(node instanceof PDFRef ? doc.context.lookup(node) : node);
  if (!dict || depth > 32) return 0;
  let total = 0;
  const names = dict.lookupMaybe(PDFName.of("Names"), PDFArray);
  if (names) total += Math.floor(names.size() / 2);
  const kids = dict.lookupMaybe(PDFName.of("Kids"), PDFArray);
  if (kids) for (const kid of kids.asArray()) total += nameTreeCount(doc, kid, depth + 1);
  return total;
}

function isDctOnly(dict: PDFDict): boolean {
  const filter = dict.get(PDFName.of("Filter"));
  const one = filter instanceof PDFArray && filter.size() === 1 ? filter.get(0) : filter;
  return one instanceof PDFName && one.decodeText() === "DCTDecode";
}

/** Cleans an already loaded document in place and reports what it found. */
export function removeHiddenData(doc: PDFDocument, original: Uint8Array): HiddenDataFound {
  const found: HiddenDataFound = {
    info: false,
    xmp: 0,
    attachments: 0,
    scripts: 0,
    appData: 0,
    thumbnails: 0,
    photos: 0,
    photosWithLocation: 0,
    earlierVersions: countEarlierVersions(original),
  };
  const { context, catalog } = doc;

  const info = asDict(context.trailerInfo.Info ? context.lookup(context.trailerInfo.Info) : undefined);
  if (info && info.keys().length > 0) found.info = true;
  context.trailerInfo.Info = undefined;

  const names = catalog.lookupMaybe(PDFName.of("Names"), PDFDict);
  if (names) {
    const files = names.get(PDFName.of("EmbeddedFiles"));
    if (files) {
      found.attachments += nameTreeCount(doc, files);
      names.delete(PDFName.of("EmbeddedFiles"));
    }
    const js = names.get(PDFName.of("JavaScript"));
    if (js) {
      found.scripts += Math.max(1, nameTreeCount(doc, js));
      names.delete(PDFName.of("JavaScript"));
    }
  }
  catalog.delete(PDFName.of("AF"));
  catalog.delete(PDFName.of("Collection"));
  if (catalog.has(PDFName.of("OpenAction")) && actionIsRisky(doc, catalog.get(PDFName.of("OpenAction")))) {
    found.scripts += 1;
    catalog.delete(PDFName.of("OpenAction"));
  }
  const acroForm = catalog.lookupMaybe(PDFName.of("AcroForm"), PDFDict);
  if (acroForm?.has(PDFName.of("XFA"))) {
    found.scripts += 1;
    acroForm.delete(PDFName.of("XFA"));
  }
  if (catalog.has(PDFName.of("SpiderInfo"))) {
    found.appData += 1;
    catalog.delete(PDFName.of("SpiderInfo"));
  }

  for (const page of doc.getPages()) {
    const annots = page.node.lookupMaybe(PDFName.of("Annots"), PDFArray);
    if (!annots) continue;
    const keep = annots.asArray().filter((entry) => {
      const annot = asDict(entry instanceof PDFRef ? context.lookup(entry) : entry);
      if (annot?.lookupMaybe(PDFName.of("Subtype"), PDFName)?.decodeText() === "FileAttachment") {
        found.attachments += 1;
        return false;
      }
      return true;
    });
    if (keep.length !== annots.size()) page.node.set(PDFName.of("Annots"), context.obj(keep));
  }

  for (const [ref, obj] of context.enumerateIndirectObjects()) {
    const dict = asDict(obj);
    if (!dict) continue;
    if (dict.has(PDFName.of("Metadata"))) found.xmp += 1;
    if (dict.has(PDFName.of("PieceInfo"))) found.appData += 1;
    if (dict.has(PDFName.of("Thumb"))) found.thumbnails += 1;
    if (dict.has(PDFName.of("AA"))) found.scripts += 1;
    for (const key of DROP_KEYS) dict.delete(key);
    if (dict.has(PDFName.of("A")) && actionIsRisky(doc, dict.get(PDFName.of("A")))) {
      found.scripts += 1;
      dict.delete(PDFName.of("A"));
    }
    dict.delete(PDFName.of("AF"));

    if (obj instanceof PDFRawStream && dict.lookupMaybe(PDFName.of("Subtype"), PDFName)?.decodeText() === "Image" && isDctOnly(dict)) {
      const stripped = stripJpegMetadata(obj.contents);
      if (stripped.removed) {
        found.photos += 1;
        if (stripped.hadLocation) found.photosWithLocation += 1;
        context.assign(ref, PDFRawStream.of(dict, stripped.bytes));
      }
    }
  }

  dropUnreachable(context);
  return found;
}

/** "Removed: author, app and date details, 2 attached files, ..." Same wording as the desktop app. */
export function hiddenDataSummary(f: HiddenDataFound): string {
  const parts: string[] = [];
  if (f.info) parts.push(tr("author, app and date details"));
  if (f.xmp > 0) parts.push(tr("{{count}} XMP metadata blocks", { count: f.xmp }));
  if (f.attachments > 0) parts.push(tr("{{count}} attached files", { count: f.attachments }));
  if (f.scripts > 0) parts.push(tr("{{count}} scripts and automatic actions", { count: f.scripts }));
  if (f.appData + f.thumbnails > 0) parts.push(tr("{{count}} hidden previews and app-data blocks", { count: f.appData + f.thumbnails }));
  if (f.photos > 0) {
    parts.push(
      f.photosWithLocation > 0
        ? tr("camera details from {{count}} photos, {{located}} with a GPS location", { count: f.photos, located: f.photosWithLocation })
        : tr("camera details from {{count}} photos", { count: f.photos }),
    );
  }
  if (f.earlierVersions > 0) parts.push(tr("{{count}} earlier versions of the file", { count: f.earlierVersions }));
  if (parts.length === 0) return tr("No hidden data found. Saved a fresh copy anyway.");
  return tr("Removed: {{list}}.", { list: parts.join(", ") });
}

export const removeHiddenDataEngine: Engine = async ({ files }) => {
  const file = files[0];
  if (!file) throw new Error(tr("Add a PDF to clean."));
  const original = new Uint8Array(await file.arrayBuffer());

  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(original, { updateMetadata: false });
  } catch (err) {
    if (err instanceof EncryptedPDFError) throw new Error(tr("This PDF is password protected. Unlock it first with Protect & Unlock PDF."));
    throw err;
  }
  const found = removeHiddenData(doc, original);
  // No field appearances redrawn, no producer stamped: the file should come
  // out with less in it, not with pdf-lib's own details added.
  const bytes = await doc.save({ updateFieldAppearances: false });

  return {
    files: [
      {
        name: file.name.replace(/\.pdf$/i, "") + "-clean.pdf",
        blob: new Blob([bytes as BlobPart], { type: "application/pdf" }),
      },
    ],
    summary: hiddenDataSummary(found),
    isPreview: false,
  };
};
