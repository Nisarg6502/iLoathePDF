/**
 * Works out how large each image in a PDF is actually drawn, by reading the
 * page content streams: it follows q/Q/cm to keep the current transform and
 * notes the size whenever an image is painted with Do. Form XObjects are
 * followed with their own matrix and resources.
 *
 * Compress uses this to scale an image down to the resolution it is shown at
 * instead of guessing from the page size.
 */
import { PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, PDFRef, PDFStream, decodePDFRawStream, type PDFDocument, type PDFObject } from "pdf-lib";

type Matrix = [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
const MAX_FORM_DEPTH = 12;

/** Concatenate m onto ctm, as the cm operator does. */
function multiply(m: Matrix, ctm: Matrix): Matrix {
  const [a1, b1, c1, d1, e1, f1] = m;
  const [a2, b2, c2, d2, e2, f2] = ctm;
  return [
    a1 * a2 + b1 * c2,
    a1 * b2 + b1 * d2,
    c1 * a2 + d1 * c2,
    c1 * b2 + d1 * d2,
    e1 * a2 + f1 * c2 + e2,
    e1 * b2 + f1 * d2 + f2,
  ];
}

/** Largest size, in points, an image is drawn at anywhere in the document. */
export interface DrawnSize {
  width: number;
  height: number;
}

const WHITESPACE = new Set([0, 9, 10, 12, 13, 32]);
const DELIMITERS = new Set("()<>[]{}/%".split("").map((c) => c.charCodeAt(0)));

function isRegular(b: number): boolean {
  return !WHITESPACE.has(b) && !DELIMITERS.has(b);
}

type Operand = number | { name: string } | null;

/** Calls `onOperator` for each operator in a content stream, with its operands. */
function scan(bytes: Uint8Array, onOperator: (op: string, operands: Operand[]) => void): void {
  const operands: Operand[] = [];
  let i = 0;
  const n = bytes.length;
  while (i < n) {
    const b = bytes[i];
    if (WHITESPACE.has(b)) {
      i++;
    } else if (b === 0x25 /* % */) {
      while (i < n && bytes[i] !== 10 && bytes[i] !== 13) i++;
    } else if (b === 0x28 /* ( */) {
      let depth = 0;
      for (; i < n; i++) {
        const c = bytes[i];
        if (c === 0x5c /* \ */) i++;
        else if (c === 0x28) depth++;
        else if (c === 0x29 && --depth === 0) break;
      }
      i++;
      operands.push(null);
    } else if (b === 0x3c /* < */) {
      if (bytes[i + 1] === 0x3c) i += 2;
      else {
        while (i < n && bytes[i] !== 0x3e) i++;
        i++;
        operands.push(null);
      }
    } else if (b === 0x3e /* > */) {
      i += bytes[i + 1] === 0x3e ? 2 : 1;
      operands.push(null);
    } else if (b === 0x5b || b === 0x5d || b === 0x7b || b === 0x7d) {
      i++;
      operands.push(null);
    } else if (b === 0x2f /* / */) {
      let j = i + 1;
      while (j < n && isRegular(bytes[j])) j++;
      operands.push({ name: decodeName(bytes.subarray(i + 1, j)) });
      i = j;
    } else {
      let j = i;
      while (j < n && isRegular(bytes[j])) j++;
      if (j === i) {
        i++;
        continue;
      }
      const word = String.fromCharCode(...bytes.subarray(i, j));
      i = j;
      if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(word)) {
        operands.push(Number(word));
        continue;
      }
      if (word === "BI") {
        // Inline image: skip its data, which ends at whitespace + "EI".
        const id = indexOfWord(bytes, "ID", i);
        if (id < 0) return;
        let k = id + 3;
        while (k < n && !(WHITESPACE.has(bytes[k - 1]) && bytes[k] === 0x45 && bytes[k + 1] === 0x49 && (k + 2 >= n || !isRegular(bytes[k + 2])))) k++;
        i = k + 2;
        operands.length = 0;
        continue;
      }
      onOperator(word, operands);
      operands.length = 0;
    }
  }
}

function indexOfWord(bytes: Uint8Array, word: string, from: number): number {
  const a = word.charCodeAt(0);
  const b = word.charCodeAt(1);
  for (let k = from; k < bytes.length - 1; k++) {
    if (bytes[k] === a && bytes[k + 1] === b && (k === 0 || !isRegular(bytes[k - 1])) && (k + 2 >= bytes.length || !isRegular(bytes[k + 2]))) return k;
  }
  return -1;
}

function decodeName(raw: Uint8Array): string {
  let out = "";
  for (let k = 0; k < raw.length; k++) {
    if (raw[k] === 0x23 /* # */ && k + 2 < raw.length) {
      out += String.fromCharCode(parseInt(String.fromCharCode(raw[k + 1], raw[k + 2]), 16));
      k += 2;
    } else {
      out += String.fromCharCode(raw[k]);
    }
  }
  return out;
}

function streamBytes(stream: PDFObject | undefined): Uint8Array | null {
  try {
    if (stream instanceof PDFRawStream) return decodePDFRawStream(stream).decode();
    // Streams built in memory (not read from a file) hold their contents unencoded.
    if (stream instanceof PDFStream) return "getUnencodedContents" in stream && typeof stream.getUnencodedContents === "function" ? stream.getUnencodedContents() : stream.getContents();
  } catch {
    // A filter pdf-lib cannot decode: treat the stream as empty.
  }
  return null;
}

function contentBytes(contents: PDFObject | undefined, doc: PDFDocument): Uint8Array[] {
  const resolved = contents instanceof PDFRef ? doc.context.lookup(contents) : contents;
  if (resolved instanceof PDFArray) {
    return resolved.asArray().flatMap((part) => contentBytes(part, doc));
  }
  const bytes = streamBytes(resolved);
  return bytes ? [bytes] : [];
}

function matrixOf(dict: PDFDict): Matrix {
  const m = dict.lookup(PDFName.of("Matrix"));
  if (!(m instanceof PDFArray) || m.size() !== 6) return IDENTITY;
  const values = m.asArray().map((v) => (v instanceof PDFNumber ? v.asNumber() : NaN));
  return values.every(Number.isFinite) ? (values as Matrix) : IDENTITY;
}

/**
 * Maps each image XObject (by its reference, as a string) to the largest
 * size it is drawn at. Images the content never paints (in annotations,
 * patterns, or behind an unreadable stream) are missing from the map.
 */
export function drawnImageSizes(doc: PDFDocument): Map<string, DrawnSize> {
  const sizes = new Map<string, DrawnSize>();

  const run = (streams: Uint8Array[], resources: PDFDict | undefined, start: Matrix, depth: number, path: Set<string>) => {
    const xobjects = resources?.lookup(PDFName.of("XObject"));
    const stack: Matrix[] = [];
    let ctm = start;
    // Content split across several streams is one stream joined by whitespace.
    for (const bytes of streams) {
      scan(bytes, (op, operands) => {
        if (op === "q") stack.push(ctm);
        else if (op === "Q") ctm = stack.pop() ?? ctm;
        else if (op === "cm") {
          const m = operands.slice(-6);
          if (m.length === 6 && m.every((v) => typeof v === "number")) ctm = multiply(m as Matrix, ctm);
        } else if (op === "Do") {
          const operand = operands[operands.length - 1];
          if (!operand || typeof operand !== "object" || !(xobjects instanceof PDFDict)) return;
          const raw = xobjects.get(PDFName.of(operand.name));
          if (!(raw instanceof PDFRef)) return;
          const xobject = doc.context.lookup(raw);
          if (!(xobject instanceof PDFStream)) return;
          const subtype = xobject.dict.lookup(PDFName.of("Subtype"));
          const key = raw.toString();
          if (subtype === PDFName.of("Image")) {
            const width = Math.hypot(ctm[0], ctm[1]);
            const height = Math.hypot(ctm[2], ctm[3]);
            const seen = sizes.get(key);
            sizes.set(key, { width: Math.max(width, seen?.width ?? 0), height: Math.max(height, seen?.height ?? 0) });
          } else if (subtype === PDFName.of("Form") && depth < MAX_FORM_DEPTH && !path.has(key)) {
            const formResources = xobject.dict.lookup(PDFName.of("Resources"));
            const bytes = streamBytes(xobject);
            if (!bytes) return;
            path.add(key);
            run([bytes], formResources instanceof PDFDict ? formResources : resources, multiply(matrixOf(xobject.dict), ctm), depth + 1, path);
            path.delete(key);
          }
        }
      });
    }
  };

  for (const page of doc.getPages()) {
    try {
      run(contentBytes(page.node.get(PDFName.of("Contents")), doc), page.node.Resources(), IDENTITY, 0, new Set());
    } catch {
      // A page we cannot read leaves its images out of the map, so they are
      // recompressed at their own size rather than scaled down.
    }
  }
  return sizes;
}
