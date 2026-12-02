/**
 * The single source of truth for every tool the app offers.
 *
 * The Home grid, the router, the whole-window drop routing and the tool
 * workspace all read from this array. Adding a tool is a one-entry change
 * here plus (optionally) an options form in OptionsPanel.tsx.
 */

import type { LucideIcon } from "lucide-react";
import {
  Combine,
  BookOpen,
  Crop,
  FileArchive,
  FolderArchive,
  FileCode,
  FileText,
  EyeOff,
  Fingerprint,
  FileImage,
  FileOutput,
  FileSpreadsheet,
  Images,
  Layers,
  ScanLine,
  Lock,
  ShieldCheck,
  Minimize2,
  Replace,
  ScanText,
  Scissors,
  Signature,
  Stamp,
  Table,
  Wrench,
} from "lucide-react";
import { msg } from "@iloathepdf/i18n/msg";
import type { OpName } from "./jobs";

export type ToolGroup = "pdf" | "image" | "document";

export type Tint = "a" | "b" | "c" | "d" | "e" | "f" | "g" | "h" | "i" | "j" | "k" | "l" | "m" | "o" | "p" | "q" | "r" | "s" | "t" | "u" | "v" | "w" | "x" | "y";

export type OptionValue = string | number | boolean;
export type OptionValues = Record<string, OptionValue>;

export interface Tool {
  /** Stable id, also the URL segment. */
  id: string;
  /** Route path, always "/t/{id}". */
  path: string;
  title: string;
  /** One line. Shown on the Home card and under the tool heading. */
  description: string;
  icon: LucideIcon;
  group: ToolGroup;
  tint: Tint;
  /** Sidecar operation this tool runs. */
  op: OpName;
  /** Lower-case extensions, no dot. Used to filter drops and browse dialogs. */
  accepts: string[];
  /** Human label for the accepted set, e.g. "PDF files". */
  acceptsLabel: string;
  /** Does the tool take more than one input file? */
  multiple: boolean;
  /** Does the order of the inputs change the result? */
  ordered: boolean;
  /** Verb on the run button. */
  action: string;
  /** Initial values for the tool's options form. */
  defaults: OptionValues;
}

export const IMAGE_EXTS = [
  "jpg",
  "jpeg",
  "png",
  "webp",
  "heic",
  "heif",
  "bmp",
  "tif",
  "tiff",
  "gif",
];

export const TOOLS: Tool[] = [
  {
    id: "merge",
    path: "/t/merge",
    title: "Merge PDF",
    description: "Combine several PDFs into one, in the order you choose.",
    icon: Combine,
    group: "pdf",
    tint: "a",
    op: "pdf.merge",
    accepts: ["pdf"],
    acceptsLabel: "PDF files",
    multiple: true,
    ordered: true,
    action: "Merge PDFs",
    defaults: { outputName: "merged" },
  },
  {
    id: "split",
    path: "/t/split",
    title: "Split PDF",
    description: "Cut a PDF into ranges, or pull out just the pages you need.",
    icon: Scissors,
    group: "pdf",
    tint: "b",
    op: "pdf.split",
    accepts: ["pdf"],
    acceptsLabel: "a PDF file",
    multiple: false,
    ordered: false,
    action: "Split PDF",
    defaults: { mode: "ranges", ranges: "1-3", every: 2, pages: "1" },
  },
  {
    id: "organize",
    path: "/t/organize",
    title: "Organize pages",
    description: "Reorder, rotate and drop pages on a page-by-page canvas.",
    icon: Replace,
    group: "pdf",
    tint: "c",
    op: "pdf.organize",
    accepts: ["pdf"],
    acceptsLabel: "a PDF file",
    multiple: false,
    ordered: false,
    action: "Save PDF",
    // Blank = "<original name>-organized", like the web app; a fixed default made every run write the same organized.pdf over the last.
    defaults: { outputName: "" },
  },
  {
    id: "sign",
    path: "/t/sign",
    title: "Sign & Fill",
    description: "Draw or upload a signature, add text, dates and initials, or mark the page up with highlights and boxes.",
    icon: Signature,
    group: "pdf",
    tint: "h",
    op: "pdf.sign",
    accepts: ["pdf"],
    acceptsLabel: "a PDF file",
    multiple: false,
    ordered: false,
    action: "Export signed PDF",
    defaults: {},
  },
  {
    id: "protect",
    path: "/t/protect",
    title: "Protect & Unlock PDF",
    description: "Add or remove a password that's required to open the file.",
    icon: Lock,
    group: "pdf",
    tint: "i",
    op: "pdf.protect",
    accepts: ["pdf"],
    acceptsLabel: "a PDF file",
    multiple: false,
    ordered: false,
    action: "Save PDF",
    defaults: { mode: "protect", password: "", confirmPassword: "" },
  },
  {
    id: "compress",
    path: "/t/compress",
    title: "Compress PDF",
    description: "Shrink a PDF for email, with the quality trade-off in view.",
    icon: Minimize2,
    group: "pdf",
    tint: "d",
    op: "pdf.compress",
    accepts: ["pdf"],
    acceptsLabel: "a PDF file",
    multiple: false,
    ordered: false,
    action: "Compress PDF",
    defaults: { level: "balanced" },
  },
  {
    id: "pdf-to-image",
    path: "/t/pdf-to-image",
    title: "PDF to images",
    description: "Render every page as a PNG or JPG at the DPI you pick.",
    icon: FileOutput,
    group: "pdf",
    tint: "e",
    op: "pdf.to_img",
    accepts: ["pdf"],
    acceptsLabel: "a PDF file",
    multiple: false,
    ordered: false,
    action: "Export images",
    defaults: { format: "png", dpi: 150, pages: "" },
  },
  {
    id: "image-to-pdf",
    path: "/t/image-to-pdf",
    title: "Images to PDF",
    description: "Turn scans and photos into one PDF, one image per page.",
    icon: FileImage,
    group: "image",
    tint: "f",
    op: "img.to_pdf",
    accepts: IMAGE_EXTS,
    acceptsLabel: "images",
    multiple: true,
    ordered: true,
    action: "Create PDF",
    defaults: { outputName: "images", page_size: "fit", orientation: "auto", margin_mm: 0 },
  },
  {
    id: "scan",
    path: "/t/scan",
    title: "PDF Scanner",
    description: "Clean up photos of paper (shadows, dull colour) and join them into one PDF.",
    icon: ScanLine,
    group: "image",
    tint: "w",
    op: "scan.to_pdf",
    accepts: IMAGE_EXTS,
    acceptsLabel: "photos of pages",
    multiple: true,
    ordered: true,
    action: "Create PDF",
    defaults: { outputName: "scan", mode: "enhanced", page_size: "a4", orientation: "auto" },
  },
  {
    id: "convert-image",
    path: "/t/convert-image",
    title: "Convert images",
    description: "HEIC, PNG, JPG and WebP both ways, with resize and strip.",
    icon: Images,
    group: "image",
    tint: "g",
    op: "img.convert",
    accepts: IMAGE_EXTS,
    acceptsLabel: "images",
    multiple: true,
    ordered: false,
    action: "Convert images",
    defaults: {
      format: "jpg",
      quality: 85,
      resizeMode: "none",
      max_px: 2000,
      percent: 50,
      strip_metadata: true,
    },
  },
  {
    id: "watermark",
    path: "/t/watermark",
    title: "Watermark, Page Numbers & Stamp",
    description: "Add a repeating watermark, sequential page numbers, or a fixed stamp to every page.",
    icon: Stamp,
    group: "pdf",
    tint: "j",
    op: "pdf.watermark",
    accepts: ["pdf"],
    acceptsLabel: "a PDF file",
    multiple: false,
    ordered: false,
    action: "Save PDF",
    defaults: {
      mode: "watermark", pages: "all", customPages: "",
      watermarkContent: "text", watermarkText: "", watermarkImageDataUrl: "",
      watermarkFontSize: 48, watermarkColor: "#888888",
      watermarkOpacity: 0.35, watermarkRotation: 45, watermarkPlacement: "single",
      pageNumberPosition: "bottom-center", pageNumberFormat: "n", pageNumberStart: 1,
      pageNumberFontSize: 11, pageNumberColor: "#000000",
      stampContent: "text", stampText: "", stampImageDataUrl: "", stampPosition: "bottom-right",
      stampFontSize: 24, stampColor: "#000000",
    },
  },
  {
    id: "redact",
    path: "/t/redact",
    title: "Redact PDF",
    description: "Black out sensitive text, photos or signatures — visually or for good.",
    icon: EyeOff,
    group: "pdf",
    tint: "k",
    op: "pdf.redact",
    accepts: ["pdf"],
    acceptsLabel: "a PDF file",
    multiple: false,
    ordered: false,
    action: "Save PDF",
    defaults: { mode: "visual" },
  },
  {
    id: "ocr",
    path: "/t/ocr",
    title: "OCR → Searchable PDF",
    description: "Add an invisible text layer to a scanned PDF so it's searchable and selectable.",
    icon: ScanText,
    group: "pdf",
    tint: "l",
    op: "pdf.ocr",
    accepts: ["pdf"],
    acceptsLabel: "a PDF file",
    multiple: false,
    ordered: false,
    action: "Save PDF",
    defaults: {},
  },
  {
    id: "pdf-to-excel",
    path: "/t/pdf-to-excel",
    title: "PDF to Excel",
    description: "Extract tables from a PDF into a real, editable spreadsheet.",
    icon: FileSpreadsheet,
    group: "pdf",
    tint: "m",
    op: "pdf.to_excel",
    accepts: ["pdf"],
    acceptsLabel: "a PDF file",
    multiple: false,
    ordered: false,
    action: "Save Excel",
    defaults: {},
  },
  {
    id: "crop",
    path: "/t/crop",
    title: "Crop PDF",
    description: "Trim the margins off every page, or just the pages you pick.",
    icon: Crop,
    group: "pdf",
    tint: "o",
    op: "pdf.crop",
    accepts: ["pdf"],
    acceptsLabel: "a PDF file",
    multiple: false,
    ordered: false,
    action: "Crop PDF",
    defaults: { top: 0, right: 0, bottom: 0, left: 0, pages: "" },
  },
  {
    id: "flatten",
    path: "/t/flatten",
    title: "Flatten PDF",
    description: "Bake form fields and annotations into the page so they can't be edited.",
    icon: Layers,
    group: "pdf",
    tint: "p",
    op: "pdf.flatten",
    accepts: ["pdf"],
    acceptsLabel: "a PDF file",
    multiple: false,
    ordered: false,
    action: "Flatten PDF",
    defaults: {},
  },
  {
    id: "remove-hidden-data",
    path: "/t/remove-hidden-data",
    title: "Remove hidden data",
    description: "Strip the author, app details, earlier versions, attached files, scripts and photo locations a PDF carries out of sight.",
    icon: Fingerprint,
    group: "pdf",
    tint: "x",
    op: "pdf.clean",
    accepts: ["pdf"],
    acceptsLabel: "a PDF file",
    multiple: false,
    ordered: false,
    action: "Remove hidden data",
    defaults: {},
  },
  {
    id: "repair",
    path: "/t/repair",
    title: "Repair PDF",
    description: "Rebuild a damaged PDF that won't open, or opens with errors, into a clean file.",
    icon: Wrench,
    group: "pdf",
    tint: "y",
    op: "pdf.repair",
    accepts: ["pdf"],
    acceptsLabel: "a PDF file",
    multiple: false,
    ordered: false,
    action: "Repair PDF",
    defaults: {},
  },
  {
    id: "pdfa",
    path: "/t/pdfa",
    title: "PDF to PDF/A",
    description: "Convert a PDF to PDF/A-2b for long-term archiving.",
    icon: ShieldCheck,
    group: "pdf",
    tint: "u",
    op: "pdf.pdfa",
    accepts: ["pdf"],
    acceptsLabel: "a PDF file",
    multiple: false,
    ordered: false,
    action: "Convert to PDF/A",
    defaults: {},
  },
  {
    id: "reader",
    path: "/t/reader",
    title: "PDF Reader",
    description: "Read a PDF here: scroll, zoom and search. Nothing leaves your machine.",
    icon: BookOpen,
    group: "pdf",
    tint: "v",
    // A viewer has nothing to run; the workspace never calls this.
    op: "pdf.info",
    accepts: ["pdf"],
    acceptsLabel: "a PDF file",
    multiple: false,
    ordered: false,
    action: "Open",
    defaults: {},
  },
  {
    id: "txt-to-pdf",
    path: "/t/txt-to-pdf",
    title: "TXT to PDF",
    description: "Turn plain-text files into PDFs, one PDF per file.",
    icon: FileText,
    group: "document",
    tint: "q",
    op: "txt.to_pdf",
    accepts: ["txt", "text", "log"],
    acceptsLabel: "text files",
    multiple: true,
    ordered: false,
    action: "Create PDFs",
    defaults: { page_size: "a4", orientation: "portrait", margin_mm: 20, font: "sans", font_size: 11 },
  },
  {
    id: "csv-to-pdf",
    path: "/t/csv-to-pdf",
    title: "CSV to PDF",
    description: "Lay a CSV out as a table, with the header repeated on every page.",
    icon: Table,
    group: "document",
    tint: "r",
    op: "csv.to_pdf",
    accepts: ["csv", "tsv"],
    acceptsLabel: "CSV files",
    multiple: true,
    ordered: false,
    action: "Create PDFs",
    defaults: { page_size: "a4", orientation: "auto", margin_mm: 15 },
  },
  {
    id: "html-to-pdf",
    path: "/t/html-to-pdf",
    title: "HTML to PDF",
    description: "Convert simple HTML pages (headings, lists, tables) into PDFs.",
    icon: FileCode,
    group: "document",
    tint: "s",
    op: "html.to_pdf",
    accepts: ["html", "htm"],
    acceptsLabel: "HTML files",
    multiple: true,
    ordered: false,
    action: "Create PDFs",
    defaults: { page_size: "a4", orientation: "portrait", margin_mm: 20, font_size: 11 },
  },
  {
    id: "zip-to-pdf",
    path: "/t/zip-to-pdf",
    title: "ZIP to PDF",
    description: "Join the images, PDFs and text files inside a ZIP into one PDF.",
    icon: FileArchive,
    group: "document",
    tint: "t",
    op: "zip.to_pdf",
    accepts: ["zip"],
    acceptsLabel: "a ZIP file",
    multiple: false,
    ordered: false,
    action: "Create PDF",
    defaults: { page_size: "fit", orientation: "auto" },
  },
  {
    id: "extract-zip",
    path: "/t/extract-zip",
    title: "Extract ZIP",
    description: "Unpack a ZIP next to itself, safely. Nothing that exists is overwritten.",
    icon: FolderArchive,
    group: "document",
    tint: "t",
    op: "zip.extract",
    accepts: ["zip"],
    acceptsLabel: "a ZIP file",
    multiple: false,
    ordered: false,
    action: "Extract",
    defaults: { mode: "folder" },
  },
];

export const GROUP_LABEL: Record<ToolGroup, string> = {
  pdf: msg("PDF tools"),
  image: msg("Image tools"),
  document: msg("Documents to PDF"),
};

export const GROUP_BLURB: Record<ToolGroup, string> = {
  pdf: "Everything that reads or writes a PDF.",
  image: "Photos and scans, in and out of PDF.",
  document: "Text, tables, web pages and archives, turned into PDFs.",
};

export function toolById(id: string | undefined): Tool | undefined {
  return TOOLS.find((t) => t.id === id);
}

export function toolsInGroup(group: ToolGroup): Tool[] {
  return TOOLS.filter((t) => t.group === group);
}

/** "photo.HEIC" -> "heic". Returns "" when there is no extension. */
export function extOf(nameOrPath: string): string {
  const base = nameOrPath.split(/[\\/]/).pop() ?? nameOrPath;
  const i = base.lastIndexOf(".");
  return i > 0 ? base.slice(i + 1).toLowerCase() : "";
}

export function toolAccepts(tool: Tool, nameOrPath: string): boolean {
  return tool.accepts.includes(extOf(nameOrPath));
}

/**
 * Given a dropped set of names, which tools could plausibly handle them?
 * Used by the whole-window drop target on Home.
 */
export function suggestTools(names: string[]): Tool[] {
  if (names.length === 0) return [];
  const exts = new Set(names.map(extOf));
  const usable = TOOLS.filter((t) => [...exts].every((e) => t.accepts.includes(e)));
  return usable
    .filter((t) => (names.length > 1 ? t.multiple : true))
    .sort((a, b) => {
      // Multi-file drops most likely mean a combining tool.
      if (names.length > 1) return Number(b.ordered) - Number(a.ordered);
      return 0;
    });
}
