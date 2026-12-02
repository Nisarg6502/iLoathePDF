"""pdf.repair -- rebuild a damaged PDF into a clean, well-formed file.
See PROTOCOL.md.

Two engines, tried in order:

  1. qpdf (through pikepdf). It reconstructs a missing or broken
     cross-reference table by scanning the file for objects, skips what it
     cannot read, and writes a fresh file. Text, fonts and images are copied,
     not redrawn, so nothing is lost that was still readable.
  2. Ghostscript, when qpdf cannot open the file at all or fails while
     writing it. Ghostscript interprets the pages and writes a new PDF, which
     gets through damage qpdf refuses, at the cost of form fields and some
     interactive features.

A password-protected file is ENCRYPTED_PDF: unlock it first.
"""
from __future__ import annotations

import re
from pathlib import Path

from ._common import (
    OpError,
    ProgressFn,
    atomic_output,
    existing_file,
    find_ghostscript,
    require,
    size_of,
)


def _pages_of(path: Path) -> int:
    import pikepdf

    with pikepdf.open(str(path)) as pdf:
        return len(pdf.pages)


_EMPTY_OPS = re.compile(rb"(?:[-\d.\s]+cm)|\bq\b|\bQ\b")


def _draws_anything(path: Path) -> bool:
    """Ghostscript turns a file it cannot read into one blank page. That is
    not a repair, so a result where no page draws anything counts as failure."""
    import pikepdf

    with pikepdf.open(str(path)) as pdf:
        for page in pdf.pages:
            resources = page.obj.get("/Resources")
            if isinstance(resources, pikepdf.Dictionary) and any(
                k in resources for k in ("/Font", "/XObject", "/Shading")
            ):
                return True
            contents = page.obj.get("/Contents")
            streams = list(contents) if isinstance(contents, pikepdf.Array) else [contents]
            content = b""
            for stream in streams:
                if isinstance(stream, pikepdf.Stream):
                    try:
                        content += stream.read_bytes()
                    except pikepdf.PdfError:
                        pass
            if _EMPTY_OPS.sub(b"", content).strip():
                return True
    return False


def _repair_qpdf(src: Path, tmp: Path, progress: ProgressFn) -> int:
    """Returns how many problems qpdf reported and worked around."""
    import pikepdf

    with pikepdf.open(str(src), attempt_recovery=True) as pdf:
        progress(40, "Rebuilding")
        if len(pdf.pages) == 0:
            raise pikepdf.PdfError("no readable pages")
        pdf.save(
            str(tmp),
            compress_streams=True,
            object_stream_mode=pikepdf.ObjectStreamMode.generate,
            fix_metadata_version=False,
        )
        return len(pdf.get_warnings())


def _repair_ghostscript(src: Path, tmp: Path, progress: ProgressFn) -> None:
    from .pdf_compress import run_gs

    gs = find_ghostscript()
    argv = [
        gs,
        "-dSAFER",
        "-dBATCH",
        "-dNOPAUSE",
        "-dQUIET",
        "-sDEVICE=pdfwrite",
        "-dCompatibilityLevel=1.7",
        # Keep pictures as they are: this is a repair, not a compress.
        "-dAutoFilterColorImages=false",
        "-dAutoFilterGrayImages=false",
        "-dColorImageFilter=/FlateEncode",
        "-dGrayImageFilter=/FlateEncode",
        "-dDownsampleColorImages=false",
        "-dDownsampleGrayImages=false",
        "-dDownsampleMonoImages=false",
        "-dPassThroughJPEGImages=true",
        f"-sOutputFile={tmp}",
        str(src),
    ]
    run_gs(argv, tmp, progress, "Rebuilding with Ghostscript")


def run(params: dict, progress: ProgressFn) -> dict:
    import pikepdf

    src = existing_file(require(params, "input"))
    dest = Path(require(params, "output"))
    progress(5, f"Reading {src.name}")

    engine = "qpdf"
    problems = 0
    with atomic_output(dest) as tmp:
        try:
            problems = _repair_qpdf(src, tmp, progress)
        except pikepdf.PasswordError as exc:
            raise OpError("ENCRYPTED_PDF", f"{src.name} is password protected") from exc
        except (pikepdf.PdfError, RuntimeError, ValueError) as first:
            progress(30, "qpdf could not rebuild it; trying Ghostscript")
            engine = "ghostscript"
            try:
                _repair_ghostscript(src, tmp, progress)
                if not _draws_anything(tmp):
                    raise OpError("CORRUPT_PDF", "Ghostscript found nothing to draw")
            except (OpError, pikepdf.PdfError) as second:
                # Ghostscript missing or failing both mean the same thing to
                # the person: this file could not be saved.
                raise OpError(
                    "CORRUPT_PDF",
                    f"{src.name} is too badly damaged to rebuild. qpdf said: {first}",
                ) from second
            problems = 1
        try:
            pages = _pages_of(tmp)
        except pikepdf.PdfError as exc:
            raise OpError("CORRUPT_PDF", f"{src.name} could not be rebuilt into a readable PDF") from exc
        if pages == 0:
            raise OpError("CORRUPT_PDF", f"No readable pages were found in {src.name}")

    progress(100, "Done")
    return {
        "output": str(dest),
        "bytes": size_of(dest),
        "pages": pages,
        "engine": engine,
        "problems": problems,
    }
