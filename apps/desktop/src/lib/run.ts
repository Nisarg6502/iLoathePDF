/**
 * Turns a tool's picked files and option values into a sidecar job.
 *
 * Every field assembled here maps to a documented parameter in
 * sidecar/PROTOCOL.md. Kept out of the view layer so the workspace component
 * stays about layout and state, and this stays about the contract.
 */
import {
  JobError,
  runJob,
  type OpName,
  type Progress,
} from "./jobs";
import { resolveOutputDir } from "./settings";
import { isAbsolutePath, joinPath, safeFileStem, stripExt } from "./utils";
import type { OptionValues, Tool } from "./tools";
import type { ResultOf, SignElementParams } from "./jobs";
import type { PickedFile } from "@/components/FileDropZone";
import type { PdfPageItem } from "@/components/PageThumbnailGrid";
import type { CompressionSummary } from "@/components/ResultCard";
import type { SignElement } from "./signTypes";
import { isImageSignElement, isShapeSignElement } from "./signTypes";
import type { RedactBoxParams } from "./jobs";
import type { RedactBox } from "./redactTypes";
import { tr } from "@iloathepdf/i18n";

export interface JobResult {
  outputs: { path: string; bytes: number }[];
  summary?: string;
  /** Present for compress, so the result view can show before -> after. */
  compression?: CompressionSummary;
}

// ---------------------------------------------------------------------------
// Params assembly. Every value here maps to a field in sidecar/PROTOCOL.md.
// ---------------------------------------------------------------------------

/**
 * Where a tool writes its results: the folder the input came from.
 *
 * Guarded deliberately. A relative path here once fell back to "." and the
 * engine resolved that against its own working directory, so converted images
 * landed inside the app folder and looked like they had never been created.
 * Failing loudly beats scattering a user's files somewhere they will not think
 * to look.
 */
export function outputDirFor(inputPath: string): string {
  // A destination chosen in Settings or the status bar wins; otherwise results
  // land beside the input, which is the sane default for a one-off job.
  const dir = resolveOutputDir(inputPath) ?? "";
  if (!dir || !isAbsolutePath(dir)) {
    throw new JobError(
      "FILE_NOT_FOUND",
      tr("That file's location on disk is unknown, so there is nowhere to save the result. Add it again by dragging it in or using Select files."),
    );
  }
  return dir;
}

export async function execute(
  tool: Tool,
  files: PickedFile[],
  v: OptionValues,
  pages: PdfPageItem[],
  onProgress: (p: Progress) => void,
  signal: AbortSignal,
  signElements: SignElement[] = [],
  redactBoxes: RedactBox[] = [],
  /** Write here instead of the usual destination (a recipe's in-between steps use this). */
  dirOverride?: string,
  /**
   * Final say over a single-file output's path, e.g. to move it off a name
   * that is taken (quick actions never overwrite). Ops that write several
   * files already pick free names in the engine.
   */
  placeOutput: (path: string) => Promise<string> = async (path) => path,
): Promise<JobResult> {
  const first = files[0];
  const dir = dirOverride ?? outputDirFor(first.path);
  const base = stripExt(first.name);
  // A drive root already ends in a separator ("G:\"); do not double it.
  const join = (name: string) => joinPath(dir, name);
  const place = (name: string) => placeOutput(join(name));
  const opts = { onProgress, signal };
  const str = (k: string, fallback = "") => String(v[k] ?? fallback);
  const num = (k: string, fallback = 0) => Number(v[k] ?? fallback);

  const op: OpName = tool.op;

  switch (op) {
    case "pdf.merge": {
      const out = await place(`${safeFileStem(v.outputName, "merged")}.pdf`);
      const r = await runJob(
        "pdf.merge",
        { inputs: files.map((f) => ({ path: f.path })), output: out },
        opts,
      );
      return {
        outputs: [{ path: r.output, bytes: r.bytes }],
        summary: tr("{{files}} joined into {{pages}}.", { files: tr("{{count}} PDFs", { count: files.length }), pages: tr("{{count}} pages", { count: r.pages }) }),
      };
    }

    case "pdf.split": {
      const mode = str("mode", "ranges") as "ranges" | "every" | "extract" | "delete";
      const r = await runJob(
        "pdf.split",
        {
          input: first.path,
          mode,
          ranges: mode === "ranges" ? str("ranges") : undefined,
          every: mode === "every" ? num("every", 1) : undefined,
          pages: mode === "extract" || mode === "delete" ? str("pages") : undefined,
          output_dir: dir,
          base_name: base,
        },
        opts,
      );
      return { outputs: r.outputs, summary: tr("{{count}} files written.", { count: r.count }) };
    }

    case "pdf.organize": {
      // The canvas is the source of truth. If it never loaded (an unreadable
      // preview, say) fall back to the document's own order so the tool still
      // runs rather than refusing.
      let order: number[];
      let rotations: Record<string, number> = {};
      if (pages.length > 0) {
        order = pages.map((p) => p.pageNumber - 1);
        // Every page, not just the turned ones: rotation is an absolute angle and
        // a page that began at /Rotate 90 and was turned back to 0 must say so.
        for (const p of pages) rotations[String(p.pageNumber - 1)] = ((p.rotation % 360) + 360) % 360;
      } else {
        const info = await runJob("pdf.info", { input: first.path });
        order = Array.from({ length: info.pages }, (_, i) => i);
      }
      const r = await runJob(
        "pdf.organize",
        {
          input: first.path,
          output: await place(`${safeFileStem(v.outputName, `${base}-organized`)}.pdf`),
          order,
          rotations,
        },
        opts,
      );
      return {
        outputs: [{ path: r.output, bytes: r.bytes }],
        summary: tr("{{count}} pages saved.", { count: r.pages }),
      };
    }

    case "pdf.compress": {
      const r = await runJob(
        "pdf.compress",
        {
          input: first.path,
          output: await place(`${base}-compressed.pdf`),
          level: str("level", "balanced") as "lossless" | "balanced" | "strong",
        },
        opts,
      );
      return {
        outputs: [{ path: r.output, bytes: r.bytes }],
        compression: {
          originalBytes: r.original_bytes,
          bytes: r.bytes,
          engine: r.engine,
        },
      };
    }

    case "pdf.sign": {
      if (signElements.length === 0) {
        throw new JobError("BAD_PARAMS", tr("Add at least one signature, text, date, initials, highlight or box before exporting."));
      }
      const elements: SignElementParams[] = signElements.map((el) => ({
        page: el.pageIndex,
        kind: el.kind,
        x_pct: el.xPct,
        y_pct: el.yPct,
        w_pct: el.wPct,
        h_pct: el.hPct,
        ...(isImageSignElement(el)
          ? { image_b64: dataUrlToBase64(el.imageDataUrl) }
          : isShapeSignElement(el)
            ? { color: el.color }
            : { text: el.text, font_size: el.fontSize, color: el.color }),
      }));
      const r = await runJob(
        "pdf.sign",
        { input: first.path, output: await place(`${base}-signed.pdf`), elements },
        opts,
      );
      return {
        outputs: [{ path: r.output, bytes: r.bytes }],
        summary: tr("{{elements}} added across {{pages}}.", { elements: tr("{{count}} elements", { count: r.elements }), pages: tr("{{count}} pages", { count: r.pages }) }),
      };
    }

    case "pdf.redact": {
      if (redactBoxes.length === 0) {
        throw new JobError("BAD_PARAMS", tr("Add at least one box before exporting."));
      }
      const boxes: RedactBoxParams[] = redactBoxes.map((b) => ({
        page: b.pageIndex,
        x_pct: b.xPct,
        y_pct: b.yPct,
        w_pct: b.wPct,
        h_pct: b.hPct,
      }));
      const r = await runJob(
        "pdf.redact",
        { input: first.path, output: await place(`${base}-redacted.pdf`), mode: str("mode", "visual") as "visual" | "true", boxes },
        opts,
      );
      return {
        outputs: [{ path: r.output, bytes: r.bytes }],
        summary: tr(r.mode === "true" ? "{{count}} boxes redacted (true redact)." : "{{count}} boxes redacted (visual cover-up).", { count: r.boxes }),
      };
    }

    case "pdf.protect": {
      const mode = str("mode", "protect") as "protect" | "unlock";
      const suffix = mode === "protect" ? "protected" : "unlocked";
      const r = await runJob(
        "pdf.protect",
        {
          input: first.path,
          output: await place(`${base}-${suffix}.pdf`),
          mode,
          password: str("password"),
        },
        opts,
      );
      return {
        outputs: [{ path: r.output, bytes: r.bytes }],
        summary: mode === "protect" ? tr("Password protection added.") : tr("Password protection removed."),
      };
    }

    case "pdf.ocr": {
      const r = await runJob(
        "pdf.ocr",
        {
          input: first.path,
          output: await place(`${base}-searchable.pdf`),
        },
        opts,
      );
      return {
        outputs: [{ path: r.output, bytes: r.bytes }],
        summary: tr("{{count}} pages made searchable.", { count: r.pages }),
      };
    }

    case "pdf.to_excel": {
      const r = await runJob(
        "pdf.to_excel",
        {
          input: first.path,
          output: await place(`${base}-tables.xlsx`),
        },
        opts,
      );
      return {
        outputs: [{ path: r.output, bytes: r.bytes }],
        summary: tr("{{count}} sheets extracted.", { count: r.sheets }),
      };
    }

    case "pdf.crop": {
      const margins = {
        top: num("top"),
        right: num("right"),
        bottom: num("bottom"),
        left: num("left"),
      };
      const pages = str("pages").trim();
      const r = await runJob(
        "pdf.crop",
        { input: first.path, output: await place(`${base}-cropped.pdf`), pages: pages || undefined, margins },
        opts,
      );
      return {
        outputs: [{ path: r.output, bytes: r.bytes }],
        summary: tr("{{done}} of {{pages}} cropped.", { done: r.pages_cropped, pages: tr("{{count}} pages", { count: r.pages }) }),
      };
    }

    case "pdf.flatten": {
      const r = await runJob(
        "pdf.flatten",
        { input: first.path, output: await place(`${base}-flattened.pdf`) },
        opts,
      );
      return {
        outputs: [{ path: r.output, bytes: r.bytes }],
        summary:
          r.flattened === 0
            ? tr("Nothing to flatten — this PDF had no form fields or annotations.")
            : tr("{{count}} form fields / annotations flattened.", { count: r.flattened }),
      };
    }

    case "pdf.clean": {
      const r = await runJob(
        "pdf.clean",
        { input: first.path, output: await place(`${base}-clean.pdf`) },
        opts,
      );
      return { outputs: [{ path: r.output, bytes: r.bytes }], summary: cleanSummary(r) };
    }

    case "pdf.repair": {
      const r = await runJob(
        "pdf.repair",
        { input: first.path, output: await place(`${base}-repaired.pdf`) },
        opts,
      );
      const pages = tr("{{count}} pages", { count: r.pages });
      return {
        outputs: [{ path: r.output, bytes: r.bytes }],
        summary:
          r.engine === "ghostscript"
            ? tr("Rebuilt from what could be read ({{pages}}). Form fields and links may not have survived.", { pages })
            : r.problems === 0
              ? tr("No damage found. Saved a freshly rebuilt copy ({{pages}}).", { pages })
              : tr("Fixed {{count}} problems and rebuilt the file ({{pages}}).", { count: r.problems, pages }),
      };
    }

    case "scan.to_pdf": {
      const r = await runJob(
        "scan.to_pdf",
        {
          inputs: files.map((f) => f.path),
          output: await place(`${safeFileStem(v.outputName, "scan")}.pdf`),
          mode: str("mode", "enhanced") as "color" | "enhanced" | "bw",
          page_size: str("page_size", "a4") as "fit" | "a4" | "letter",
          orientation: str("orientation", "auto") as "auto" | "portrait" | "landscape",
        },
        opts,
      );
      return { outputs: [{ path: r.output, bytes: r.bytes }], summary: tr("{{count}} page PDF created.", { count: r.pages }) };
    }

    case "pdf.pdfa": {
      const r = await runJob("pdf.pdfa", { input: first.path, output: await place(`${base}-pdfa.pdf`) }, opts);
      return {
        outputs: [{ path: r.output, bytes: r.bytes }],
        summary: tr("{{pages}} converted to PDF/A-{{level}}.", { pages: tr("{{count}} pages", { count: r.pages }), level: `${r.part}${r.conformance.toLowerCase()}` }),
      };
    }

    case "txt.to_pdf":
    case "csv.to_pdf":
    case "html.to_pdf": {
      const params: import("./jobs").DocToPdfParams = {
        inputs: files.map((f) => f.path),
        output_dir: dir,
        page_size: str("page_size", "a4") as "a4" | "letter",
        orientation: str("orientation", op === "csv.to_pdf" ? "auto" : "portrait") as "portrait" | "landscape" | "auto",
        margin_mm: num("margin_mm", 20),
      };
      if (op !== "csv.to_pdf") params.font_size = num("font_size", 11);
      if (op === "txt.to_pdf") params.font = str("font", "sans") as "sans" | "mono";
      const r = await runJob(op, params, opts);
      return { outputs: r.outputs, summary: tr("{{count}} PDFs created.", { count: r.count }) };
    }

    case "zip.to_pdf": {
      const r = await runJob(
        "zip.to_pdf",
        {
          input: first.path,
          output: await place(`${base}.pdf`),
          page_size: str("page_size", "fit") as "fit" | "a4" | "letter",
          orientation: str("orientation", "auto") as "auto" | "portrait" | "landscape",
        },
        opts,
      );
      return {
        outputs: [{ path: r.output, bytes: r.bytes }],
        summary: tr(r.skipped ? "{{files}} joined into {{pages}} ({{skipped}} unsupported skipped)." : "{{files}} joined into {{pages}}.", {
          files: tr("{{count}} files", { count: r.files }),
          pages: tr("{{count}} pages", { count: r.pages }),
          skipped: r.skipped,
        }),
      };
    }

    case "zip.extract": {
      const r = await runJob(
        "zip.extract",
        { input: first.path, mode: str("mode", "folder") as "here" | "folder", output_dir: dir },
        opts,
      );
      const counts = tr("{{files}} and {{folders}} extracted.", {
        files: tr("{{count}} files", { count: r.files }),
        folders: tr("{{count}} folders", { count: r.folders }),
      });
      const notes = [counts];
      if (r.renamed) notes.push(tr("{{count}} items got a new name because the name was taken.", { count: r.renamed }));
      if (r.skipped) notes.push(tr("{{count}} shortcuts (symbolic links) were left out.", { count: r.skipped }));
      return { outputs: r.outputs, summary: notes.join(" ") };
    }

    case "pdf.to_img": {
      const pages = str("pages").trim();
      const r = await runJob(
        "pdf.to_img",
        {
          input: first.path,
          output_dir: dir,
          format: str("format", "png") as "png" | "jpg",
          dpi: num("dpi", 150),
          pages: pages || undefined,
          base_name: base,
        },
        opts,
      );
      return { outputs: r.outputs, summary: tr("{{count}} images written.", { count: r.count }) };
    }

    case "img.to_pdf": {
      const out = await place(`${safeFileStem(v.outputName, "images")}.pdf`);
      const pageSize = str("page_size", "fit") as "fit" | "a4" | "letter";
      const r = await runJob(
        "img.to_pdf",
        {
          inputs: files.map((f) => f.path),
          output: out,
          page_size: pageSize,
          orientation: str("orientation", "auto") as "auto" | "portrait" | "landscape",
          // The margin control is hidden for "fit" pages, so a stale value
          // from an earlier choice must not silently grow every page.
          margin_mm: pageSize === "fit" ? 0 : num("margin_mm", 0),
        },
        opts,
      );
      return {
        outputs: [{ path: r.output, bytes: r.bytes }],
        summary: tr("{{count}} page PDF created.", { count: r.pages }),
      };
    }

    case "img.convert": {
      const mode = str("resizeMode", "none") as "none" | "max" | "percent";
      const r = await runJob(
        "img.convert",
        {
          inputs: files.map((f) => f.path),
          output_dir: dir,
          format: str("format", "jpg") as "jpg" | "png" | "webp",
          quality: num("quality", 85),
          resize: {
            mode,
            max_px: mode === "max" ? num("max_px", 2000) : undefined,
            percent: mode === "percent" ? num("percent", 100) : undefined,
          },
          strip_metadata: Boolean(v.strip_metadata),
        },
        opts,
      );
      return { outputs: r.outputs, summary: tr("{{count}} images converted.", { count: r.count }) };
    }

    case "pdf.watermark": {
      const mode = str("mode", "watermark") as "watermark" | "page_numbers" | "stamp";
      const pages = str("pages") === "custom" ? str("customPages", "1") : str("pages", "all");
      const params: import("./jobs").PdfWatermarkParams = {
        input: first.path,
        output: await place(`${base}-${mode}.pdf`),
        mode,
        pages,
      };
      if (mode === "watermark") {
        params.watermark = {
          content: str("watermarkContent", "text") as "text" | "image",
          text: str("watermarkText") || undefined,
          image_b64: str("watermarkImageDataUrl") ? dataUrlToBase64(str("watermarkImageDataUrl")) : undefined,
          font_size: num("watermarkFontSize", 48),
          color: str("watermarkColor", "#888888"),
          opacity: num("watermarkOpacity", 0.35),
          rotation: num("watermarkRotation", 45),
          placement: str("watermarkPlacement", "single") as "single" | "tiled",
        };
      } else if (mode === "page_numbers") {
        params.page_numbers = {
          position: str("pageNumberPosition", "bottom-center"),
          format: str("pageNumberFormat", "n") as "n" | "page-n" | "n-of-total",
          start: num("pageNumberStart", 1),
          font_size: num("pageNumberFontSize", 11),
          color: str("pageNumberColor", "#000000"),
        };
      } else {
        params.stamp = {
          content: str("stampContent", "text") as "text" | "image",
          text: str("stampText") || undefined,
          image_b64: str("stampImageDataUrl") ? dataUrlToBase64(str("stampImageDataUrl")) : undefined,
          position: str("stampPosition", "bottom-right"),
          font_size: num("stampFontSize", 24),
          color: str("stampColor", "#000000"),
          max_width_pct: num("stampMaxWidthPct", 0.2),
        };
      }
      const r = await runJob("pdf.watermark", params, opts);
      return {
        outputs: [{ path: r.output, bytes: r.bytes }],
        summary: tr("{{done}} of {{pages}} updated.", { done: r.pages_affected, pages: tr("{{count}} pages", { count: r.pages }) }),
      };
    }

    default:
      throw new JobError("BAD_PARAMS", `No runner wired for ${op}`);
  }
}

/** "Removed: author, app and date details, 2 attached files, ..." Same wording as the web app. */
function cleanSummary(r: ResultOf<"pdf.clean">): string {
  const parts: string[] = [];
  if (r.info) parts.push(tr("author, app and date details"));
  if (r.xmp > 0) parts.push(tr("{{count}} XMP metadata blocks", { count: r.xmp }));
  if (r.attachments > 0) parts.push(tr("{{count}} attached files", { count: r.attachments }));
  if (r.scripts > 0) parts.push(tr("{{count}} scripts and automatic actions", { count: r.scripts }));
  if (r.app_data + r.thumbnails > 0) parts.push(tr("{{count}} hidden previews and app-data blocks", { count: r.app_data + r.thumbnails }));
  if (r.photos > 0) {
    parts.push(
      r.photos_with_location > 0
        ? tr("camera details from {{count}} photos, {{located}} with a GPS location", { count: r.photos, located: r.photos_with_location })
        : tr("camera details from {{count}} photos", { count: r.photos }),
    );
  }
  if (r.earlier_versions > 0) parts.push(tr("{{count}} earlier versions of the file", { count: r.earlier_versions }));
  if (parts.length === 0) return tr("No hidden data found. Saved a fresh copy anyway.");
  return tr("Removed: {{list}}.", { list: parts.join(", ") });
}

function dataUrlToBase64(dataUrl: string): string {
  return dataUrl.slice(dataUrl.indexOf(",") + 1);
}
