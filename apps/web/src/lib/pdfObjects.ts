import { PDFArray, PDFDict, PDFRef, PDFStream, type PDFContext, type PDFObject } from "pdf-lib";

/**
 * Deletes every object the document no longer reaches from its trailer.
 *
 * pdf-lib reads a file object by object, front to back, so it also picks up
 * what a later save replaced or deleted: the old revisions an incremental
 * update leaves in place, cross-reference streams, object streams. Saving
 * without this pass writes all of that back out. Returns how many went.
 */
export function dropUnreachable(context: PDFContext): number {
  const reachable = new Set<string>();
  const stack: PDFObject[] = [];
  const { Root, Info, Encrypt } = context.trailerInfo;
  for (const start of [Root, Info, Encrypt]) if (start) stack.push(start);

  while (stack.length > 0) {
    const obj = stack.pop()!;
    if (obj instanceof PDFRef) {
      const key = obj.toString();
      if (reachable.has(key)) continue;
      reachable.add(key);
      const target = context.lookup(obj);
      if (target) stack.push(target);
    } else if (obj instanceof PDFDict) {
      for (const [, value] of obj.entries()) stack.push(value);
    } else if (obj instanceof PDFArray) {
      for (const value of obj.asArray()) stack.push(value);
    } else if (obj instanceof PDFStream) {
      stack.push(obj.dict);
    }
  }

  let dropped = 0;
  for (const [ref] of context.enumerateIndirectObjects()) {
    if (!reachable.has(ref.toString())) {
      context.delete(ref);
      dropped += 1;
    }
  }
  return dropped;
}

/** How many incremental updates were saved on top of the first version of the file. */
export function countEarlierVersions(bytes: Uint8Array): number {
  let eofs = 0;
  // "%%EOF"
  for (let i = 0; i + 5 <= bytes.length; i++) {
    if (bytes[i] === 0x25 && bytes[i + 1] === 0x25 && bytes[i + 2] === 0x45 && bytes[i + 3] === 0x4f && bytes[i + 4] === 0x46) eofs += 1;
  }
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 2048));
  const linearized = head.includes("/Linearized") ? 1 : 0;
  return Math.max(0, eofs - 1 - linearized);
}
