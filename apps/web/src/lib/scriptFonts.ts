/**
 * Fonts for text the PDF standard fonts can't draw: Devanagari (Hindi,
 * Marathi, Sanskrit, Nepali), Kannada, and the Latin Extended letters used in
 * transliteration and most European languages (ā, ś, ł, ő ...).
 *
 * They are the same Noto fonts the site itself uses for those languages
 * (@fontsource, OFL licensed), bundled into this app's own JavaScript as
 * data, so nothing is fetched: not from another server, and not even from
 * this one (a fetch would show on the page's request counter). Each is only
 * loaded when a document actually contains that script.
 *
 * Shaping (conjuncts like क्ष, the i-sign written before its consonant, the
 * reph in श्री, Kannada's below-base forms) is done by fontkit's Indic shaper
 * when pdf-lib lays the text out. That shaper is compiled with generator
 * helpers that expect a global `regeneratorRuntime`, so it is installed here
 * before fontkit is first used.
 */
import regeneratorRuntime from "regenerator-runtime";

export type Script = "devanagari" | "kannada" | "latinExt";

const g = globalThis as { regeneratorRuntime?: unknown };
g.regeneratorRuntime ??= regeneratorRuntime;

/** Which extra font a code point needs, or null when the standard fonts (or nothing) cover it. */
export function scriptOf(cp: number): Script | null {
  if ((cp >= 0x0900 && cp <= 0x097f) || (cp >= 0xa8e0 && cp <= 0xa8ff) || (cp >= 0x1cd0 && cp <= 0x1cff) || cp === 0x20b9) return "devanagari";
  if (cp >= 0x0c80 && cp <= 0x0cff) return "kannada";
  if ((cp >= 0x0100 && cp <= 0x024f) || (cp >= 0x1e00 && cp <= 0x1eff)) return "latinExt";
  return null;
}

/** Joiners and the dotted circle belong to whatever script surrounds them. */
export function isJoiner(cp: number): boolean {
  return cp === 0x200c || cp === 0x200d || cp === 0x25cc;
}

function dataUrlBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

type Loader = () => Promise<{ default: string }>;

// Literal paths, so the bundler can see and inline each file.
const LOADERS: Record<Script, { regular: Loader; bold: Loader }> = {
  devanagari: {
    regular: () => import("@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-400-normal.woff?inline"),
    bold: () => import("@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-700-normal.woff?inline"),
  },
  kannada: {
    regular: () => import("@fontsource/noto-sans-kannada/files/noto-sans-kannada-kannada-400-normal.woff?inline"),
    bold: () => import("@fontsource/noto-sans-kannada/files/noto-sans-kannada-kannada-700-normal.woff?inline"),
  },
  latinExt: {
    regular: () => import("@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-latin-ext-400-normal.woff?inline"),
    bold: () => import("@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-latin-ext-700-normal.woff?inline"),
  },
};

export async function loadScriptFont(script: Script, bold: boolean): Promise<Uint8Array> {
  const mod = await LOADERS[script][bold ? "bold" : "regular"]();
  return dataUrlBytes(mod.default);
}

export async function loadFontkit() {
  const mod = await import("@pdf-lib/fontkit");
  return mod.default;
}
