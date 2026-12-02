/**
 * The only place the UI talks to the Rust core. FROZEN CONTRACT --
 * mirrors sidecar/PROTOCOL.md. Do not edit without updating that file.
 *
 * When running under `vite dev` in a plain browser (no Tauri), this module
 * falls back to a mock so UI work can proceed without the desktop shell.
 */

export type OpName =
  | "sys.ping"
  | "pdf.info"
  | "pdf.merge"
  | "pdf.split"
  | "pdf.organize"
  | "pdf.compress"
  | "pdf.sign"
  | "pdf.protect"
  | "pdf.watermark"
  | "pdf.redact"
  | "pdf.ocr"
  | "pdf.to_excel"
  | "pdf.crop"
  | "pdf.flatten"
  | "pdf.clean"
  | "pdf.repair"
  | "pdf.pdfa"
  | "scan.to_pdf"
  | "txt.to_pdf"
  | "csv.to_pdf"
  | "html.to_pdf"
  | "zip.to_pdf"
  | "zip.extract"
  | "img.convert"
  | "img.to_pdf"
  | "pdf.to_img";

export type ErrorCode =
  | "BAD_PARAMS"
  | "FILE_NOT_FOUND"
  | "ENCRYPTED_PDF"
  | "CORRUPT_PDF"
  | "UNSUPPORTED_FORMAT"
  | "GHOSTSCRIPT_MISSING"
  | "TESSERACT_MISSING"
  | "ALREADY_HAS_TEXT"
  | "NO_TABLES_FOUND"
  | "OUTPUT_WRITE_FAILED"
  | "CANCELLED"
  | "WRONG_PASSWORD"
  | "ENCRYPTED_ARCHIVE"
  | "CORRUPT_ARCHIVE"
  | "UNSAFE_ARCHIVE"
  | "EMPTY_ARCHIVE"
  | "INTERNAL";

export class JobError extends Error {
  readonly code: ErrorCode;
  readonly detail?: string;

  constructor(code: ErrorCode, message: string, detail?: string) {
    super(message);
    this.name = "JobError";
    this.code = code;
    this.detail = detail;
  }
}

/** Progress event forwarded from the sidecar. */
export interface Progress {
  id: string;
  pct: number;
  note: string;
}

// ---------------------------------------------------------------------------
// Params / results, one pair per operation
// ---------------------------------------------------------------------------

export interface OutputFile {
  path: string;
  bytes: number;
  width?: number;
  height?: number;
  pages?: number;
}

export interface PdfInfoParams { input: string }
export interface PdfInfoResult {
  pages: number;
  encrypted: boolean;
  bytes: number;
  page_sizes: [number, number][];
}

export interface MergeInput { path: string; pages?: string | null }
export interface PdfMergeParams { inputs: MergeInput[]; output: string }
export interface PdfMergeResult { output: string; bytes: number; pages: number }

export type SplitMode = "ranges" | "every" | "extract" | "delete";
export interface PdfSplitParams {
  input: string;
  mode: SplitMode;
  ranges?: string;
  every?: number;
  pages?: string;
  output_dir: string;
  base_name: string;
}
export interface PdfSplitResult { outputs: OutputFile[]; count: number }

export interface PdfOrganizeParams {
  input: string;
  output: string;
  order: number[];
  rotations?: Record<string, number>;
}
export interface PdfOrganizeResult { output: string; bytes: number; pages: number }

export type SignElementKind = "signature" | "initials" | "text" | "date" | "highlight" | "box";
export interface SignElementParams {
  page: number;
  kind: SignElementKind;
  x_pct: number;
  y_pct: number;
  w_pct: number;
  h_pct: number;
  /** base64 PNG, no "data:" prefix -- required for signature/initials. */
  image_b64?: string;
  /** required for text/date. */
  text?: string;
  font_size?: number;
  /** text colour, or the fill/outline colour of a highlight or box. */
  color?: string;
}
export interface PdfSignParams {
  input: string;
  output: string;
  elements: SignElementParams[];
}
export interface PdfSignResult { output: string; bytes: number; pages: number; elements: number }

export type RedactMode = "visual" | "true";
export interface RedactBoxParams {
  page: number;
  x_pct: number;
  y_pct: number;
  w_pct: number;
  h_pct: number;
}
export interface PdfRedactParams {
  input: string;
  output: string;
  mode: RedactMode;
  boxes: RedactBoxParams[];
}
export interface PdfRedactResult { output: string; bytes: number; pages: number; boxes: number; mode: RedactMode }

export interface PdfOcrParams { input: string; output: string }
export interface PdfOcrResult { output: string; bytes: number; pages: number }

export interface PdfToExcelParams { input: string; output: string }
export interface PdfToExcelResult { output: string; bytes: number; sheets: number }

export type ProtectMode = "protect" | "unlock";
export interface PdfProtectParams { input: string; output: string; mode: ProtectMode; password: string }
export interface PdfProtectResult { output: string; bytes: number }

export type CompressLevel = "lossless" | "balanced" | "strong";
export interface PdfCompressParams { input: string; output: string; level: CompressLevel }
export interface PdfCompressResult {
  output: string;
  bytes: number;
  original_bytes: number;
  ratio: number;
  engine: "pikepdf" | "ghostscript";
}

export type ImageFormat = "jpg" | "png" | "webp";
export interface ResizeSpec { mode: "none" | "max" | "percent"; max_px?: number; percent?: number }
export interface ImgConvertParams {
  inputs: string[];
  output_dir: string;
  format: ImageFormat;
  quality?: number;
  resize?: ResizeSpec;
  strip_metadata?: boolean;
  background?: string;
}
export interface ImgConvertResult { outputs: OutputFile[]; count: number }

export interface ImgToPdfParams {
  inputs: string[];
  output: string;
  page_size: "fit" | "a4" | "letter";
  orientation: "auto" | "portrait" | "landscape";
  margin_mm?: number;
}
export interface ImgToPdfResult { output: string; bytes: number; pages: number }

export interface PdfToImgParams {
  input: string;
  output_dir: string;
  format: "png" | "jpg";
  dpi?: number;
  pages?: string;
  base_name: string;
}
export interface PdfToImgResult { outputs: OutputFile[]; count: number }

export type WatermarkMode = "watermark" | "page_numbers" | "stamp";
export interface WatermarkSpecParams {
  content?: "text" | "image"; text?: string; image_b64?: string;
  font_size?: number; color?: string; opacity?: number; rotation?: number; placement?: "single" | "tiled";
}
export interface PageNumbersSpecParams {
  position: string; format: "n" | "page-n" | "n-of-total"; start: number; font_size?: number; color?: string;
}
export interface StampSpecParams {
  content: "text" | "image"; text?: string; image_b64?: string; position: string;
  font_size?: number; color?: string; max_width_pct?: number;
}
export interface PdfWatermarkParams {
  input: string; output: string; mode: WatermarkMode; pages: string;
  watermark?: WatermarkSpecParams; page_numbers?: PageNumbersSpecParams; stamp?: StampSpecParams;
}
export interface PdfWatermarkResult { output: string; bytes: number; pages: number; pages_affected: number }

export interface CropMargins { top: number; right: number; bottom: number; left: number }
export interface PdfCropParams { input: string; output: string; pages?: string; margins: CropMargins }
export interface PdfCropResult { output: string; bytes: number; pages: number; pages_cropped: number }

export interface PdfFlattenParams { input: string; output: string }
export interface PdfFlattenResult { output: string; bytes: number; pages: number; flattened: number; had_form: boolean }

export interface PdfCleanParams { input: string; output: string }
export interface PdfCleanResult {
  output: string; bytes: number; pages: number;
  /** The document information dictionary (author, app, dates) had entries. */
  info: boolean;
  xmp: number; attachments: number; scripts: number; app_data: number; thumbnails: number;
  /** JPEG photos that lost camera details, and how many of them had a GPS location. */
  photos: number; photos_with_location: number;
  /** Incremental updates saved on top of the first version. */
  earlier_versions: number;
}

export interface PdfRepairParams { input: string; output: string }
export interface PdfRepairResult { output: string; bytes: number; pages: number; engine: "qpdf" | "ghostscript"; problems: number }

export interface PdfPdfaParams { input: string; output: string }
export interface PdfPdfaResult { output: string; bytes: number; pages: number; part: number; conformance: string }

export type ScanMode = "color" | "enhanced" | "bw";
export interface ScanToPdfParams {
  inputs: string[];
  output: string;
  mode: ScanMode;
  page_size?: "fit" | "a4" | "letter";
  orientation?: "auto" | "portrait" | "landscape";
}
export interface ScanToPdfResult { output: string; bytes: number; pages: number }

export type PageSizeName = "a4" | "letter";
export interface DocToPdfParams {
  inputs: string[];
  output_dir: string;
  page_size?: PageSizeName;
  orientation?: "portrait" | "landscape" | "auto";
  margin_mm?: number;
  /** txt only */
  font?: "sans" | "mono";
  /** txt and html */
  font_size?: number;
}
export interface DocToPdfResult { outputs: OutputFile[]; count: number }

export interface ZipToPdfParams {
  input: string;
  output: string;
  page_size?: "fit" | PageSizeName;
  orientation?: "auto" | "portrait" | "landscape";
}
export interface ZipToPdfResult { output: string; bytes: number; pages: number; files: number; skipped: number }

export type ExtractMode = "here" | "folder";
export interface ZipExtractParams { input: string; mode: ExtractMode; output_dir?: string }
export interface ZipExtractResult {
  /** The new folder ("folder"), or the folder the items went into ("here"). */
  output: string;
  /** The top-level items placed, with their total size. */
  outputs: OutputFile[];
  files: number;
  folders: number;
  bytes: number;
  /** Top-level items given a " (2)" name because theirs was taken. */
  renamed: number;
  /** Symbolic links, which are never extracted. */
  skipped: number;
}

export interface PingResult { pong: boolean; version: string; python: string }

/** Maps each op to its params and result types, so runJob() is fully typed. */
export interface OpMap {
  "sys.ping": [Record<string, never>, PingResult];
  "pdf.info": [PdfInfoParams, PdfInfoResult];
  "pdf.merge": [PdfMergeParams, PdfMergeResult];
  "pdf.split": [PdfSplitParams, PdfSplitResult];
  "pdf.organize": [PdfOrganizeParams, PdfOrganizeResult];
  "pdf.compress": [PdfCompressParams, PdfCompressResult];
  "pdf.sign": [PdfSignParams, PdfSignResult];
  "pdf.protect": [PdfProtectParams, PdfProtectResult];
  "pdf.watermark": [PdfWatermarkParams, PdfWatermarkResult];
  "pdf.redact": [PdfRedactParams, PdfRedactResult];
  "pdf.ocr": [PdfOcrParams, PdfOcrResult];
  "pdf.to_excel": [PdfToExcelParams, PdfToExcelResult];
  "pdf.crop": [PdfCropParams, PdfCropResult];
  "pdf.flatten": [PdfFlattenParams, PdfFlattenResult];
  "pdf.clean": [PdfCleanParams, PdfCleanResult];
  "pdf.repair": [PdfRepairParams, PdfRepairResult];
  "pdf.pdfa": [PdfPdfaParams, PdfPdfaResult];
  "scan.to_pdf": [ScanToPdfParams, ScanToPdfResult];
  "txt.to_pdf": [DocToPdfParams, DocToPdfResult];
  "csv.to_pdf": [DocToPdfParams, DocToPdfResult];
  "html.to_pdf": [DocToPdfParams, DocToPdfResult];
  "zip.to_pdf": [ZipToPdfParams, ZipToPdfResult];
  "zip.extract": [ZipExtractParams, ZipExtractResult];
  "img.convert": [ImgConvertParams, ImgConvertResult];
  "img.to_pdf": [ImgToPdfParams, ImgToPdfResult];
  "pdf.to_img": [PdfToImgParams, PdfToImgResult];
}

export type ParamsOf<K extends keyof OpMap> = OpMap[K][0];
export type ResultOf<K extends keyof OpMap> = OpMap[K][1];

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------

export const isTauri = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

let jobCounter = 0;
export const nextJobId = (): string => `j${++jobCounter}-${Date.now().toString(36)}`;

export interface RunOptions {
  onProgress?: (p: Progress) => void;
  /** Supply to make the job cancellable; call signal.abort() to cancel. */
  signal?: AbortSignal;
}

/**
 * Run one sidecar operation. Rejects with a JobError carrying a protocol code.
 */
export async function runJob<K extends keyof OpMap>(
  op: K,
  params: ParamsOf<K>,
  options: RunOptions = {},
): Promise<ResultOf<K>> {
  const id = nextJobId();

  if (!isTauri()) {
    return mockJob(op, params, id, options) as Promise<ResultOf<K>>;
  }

  const { invoke } = await import("@tauri-apps/api/core");
  const { listen } = await import("@tauri-apps/api/event");

  const unlisten = await listen<Progress>("job://progress", (event) => {
    if (event.payload.id === id) options.onProgress?.(event.payload);
  });

  const onAbort = () => void invoke("cancel_job", { id });
  options.signal?.addEventListener("abort", onAbort, { once: true });

  try {
    return (await invoke("run_job", { id, op, params })) as ResultOf<K>;
  } catch (raw) {
    throw toJobError(raw);
  } finally {
    unlisten();
    options.signal?.removeEventListener("abort", onAbort);
  }
}

/**
 * Read a picked file's bytes into the webview, for pdf.js thumbnails.
 * In the browser the drop zone already handed us a File; under Tauri we only
 * have a path, so the Rust side reads it.
 */
export async function readFileBytes(file: { path: string; blob?: Blob }): Promise<ArrayBuffer> {
  if (file.blob) return file.blob.arrayBuffer();
  if (!isTauri()) {
    throw new JobError("FILE_NOT_FOUND", "That file's contents are not available in the browser.");
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return (await invoke("read_file_bytes", { path: file.path })) as ArrayBuffer;
}

export async function ping(): Promise<PingResult> {
  return runJob("sys.ping", {} as Record<string, never>);
}

function toJobError(raw: unknown): JobError {
  if (raw && typeof raw === "object" && "code" in raw) {
    const e = raw as { code: ErrorCode; message?: string; detail?: string };
    return new JobError(e.code, e.message ?? "Operation failed", e.detail);
  }
  return new JobError("INTERNAL", String(raw));
}

// ---------------------------------------------------------------------------
// Browser mock (vite dev without Tauri). Never reached in the packaged app.
// ---------------------------------------------------------------------------

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function mockJob(
  op: keyof OpMap,
  params: unknown,
  id: string,
  options: RunOptions,
): Promise<unknown> {
  for (const pct of [10, 35, 60, 85, 100]) {
    await sleep(180);
    if (options.signal?.aborted) throw new JobError("CANCELLED", "Cancelled");
    options.onProgress?.({ id, pct, note: `mock step ${pct}%` });
  }
  const p = params as Record<string, unknown>;
  const out = (p.output as string) ?? `${(p.output_dir as string) ?? "C:\mock"}\output`;
  switch (op) {
    case "sys.ping":
      return { pong: true, version: "0.1.0-mock", python: "mock" };
    case "pdf.info":
      return { pages: 6, encrypted: false, bytes: 234567, page_sizes: Array(6).fill([595, 842]) };
    case "pdf.compress":
      return { output: out, bytes: 61234, original_bytes: 234567, ratio: 0.739, engine: "ghostscript" };
    case "pdf.sign": {
      const elements = (p.elements as unknown[] | undefined)?.length ?? 0;
      return { output: out, bytes: 128432, pages: 6, elements };
    }
    case "zip.extract":
      return {
        output: (p.output_dir as string) ?? "C:\\mock\\archive",
        outputs: [{ path: "C:\\mock\\archive", bytes: 40000 }],
        files: 3,
        folders: 1,
        bytes: 40000,
        renamed: 0,
        skipped: 0,
      };
    case "pdf.split":
    case "txt.to_pdf":
    case "csv.to_pdf":
    case "html.to_pdf":
    case "img.convert":
    case "pdf.to_img": {
      const outputs = [1, 2, 3].map((n) => ({ path: `${out} ${n}`, bytes: 40000 + n * 900 }));
      return { outputs, count: outputs.length };
    }
    default:
      return { output: out, bytes: 128432, pages: 6 };
  }
}
