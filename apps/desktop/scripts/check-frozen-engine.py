"""Prove a packaged engine does everything the source does.

    .venv/bin/python scripts/check-frozen-engine.py <path to iloathepdf-sidecar>

The packaged engine is a trimmed copy (sidecar.spec). A module missing from it
does not stop it from starting: it breaks one tool, for whoever uses that tool.
So this runs every tool twice, once from source and once in the packaged
engine, and compares the replies and the files they wrote (pages and images by
their pixels, workbooks by their cells). A tool with no job here fails the
check, so a new one cannot be forgotten. It also fails if a library was packed
twice.

Needs the engine's venv and vendor/ghostscript.
"""

import base64
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import openpyxl
import pikepdf
import pillow_heif
from PIL import Image, ImageChops, ImageDraw
from reportlab.lib import colors
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from reportlab.pdfgen import canvas
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle

root = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(root / "sidecar"))
import main as source_engine  # noqa: E402
from ops._common import OpError, find_ghostscript, find_tesseract  # noqa: E402

pillow_heif.register_heif_opener()
IMAGES = {".png", ".jpg", ".webp", ".heic"}
PASSWORD = "secret"


def make_inputs(folder: Path) -> None:
    """One of everything the tools take."""
    doc = SimpleDocTemplate(str(folder / "table.pdf"))
    rows = [["Item", "Qty", "Price"]] + [[f"Row {n}", str(n), f"{n * 1.5:.2f}"] for n in range(60)]
    table = Table(rows)
    table.setStyle(TableStyle([("GRID", (0, 0), (-1, -1), 1, colors.black)]))
    doc.build([table])  # two pages

    # The standard fonts and the five Asian ones, none embedded: Ghostscript
    # has to supply every one of them itself.
    page = canvas.Canvas(str(folder / "fonts.pdf"))
    y = 780
    for font in ("Helvetica", "Helvetica-Bold", "Times-Roman", "Times-Italic", "Courier", "Symbol", "ZapfDingbats"):
        page.setFont(font, 16)
        page.drawString(60, y, f"{font}: The quick brown fox 0123")
        y -= 30
    for font, text in (
        ("STSong-Light", "你好世界文件"),
        ("MSung-Light", "繁體中文"),
        ("HeiseiMin-W3", "日本語の書類"),
        ("HeiseiKakuGo-W5", "カタカナ"),
        ("HYSMyeongJo-Medium", "안녕하세요"),
    ):
        pdfmetrics.registerFont(UnicodeCIDFont(font))
        page.setFont(font, 22)
        page.drawString(60, y, text)
        y -= 36
    page.save()

    photo = Image.radial_gradient("L").resize((900, 700)).convert("RGB")
    draw = ImageDraw.Draw(photo)
    draw.ellipse((200, 100, 700, 600), fill=(200, 40, 60))
    draw.text((40, 40), "Hello from the check", fill="white", font_size=60)
    photo.save(folder / "photo.jpg", quality=92)
    photo.save(folder / "photo.webp")
    photo.save(folder / "photo.heic", quality=80)
    photo.save(folder / "photo.bmp")
    photo.convert("L").save(folder / "grey.tif")
    photo.convert("P").save(folder / "palette.gif")
    photo.resize((300, 200)).convert("RGBA").save(folder / "small.png")

    page = canvas.Canvas(str(folder / "scan.pdf"))
    page.drawImage(str(folder / "photo.jpg"), 0, 0, 595, 842)
    page.save()

    with pikepdf.open(folder / "table.pdf") as pdf:
        pdf.save(folder / "owner-locked.pdf", encryption=pikepdf.Encryption(owner="boss", user="", R=6))
        pdf.save(folder / "locked.pdf", encryption=pikepdf.Encryption(owner=PASSWORD, user=PASSWORD, R=6))

    (folder / "a.txt").write_text("Hello café\n" * 90, encoding="utf-8")
    (folder / "a.csv").write_text("a,b,c\n" + "1,2,3\n" * 50, encoding="utf-8")
    (folder / "a.html").write_text(
        "<h1>Hi</h1><p>Some <b>bold</b></p><ul><li>one</li></ul><table><tr><td>1</td><td>2</td></tr></table>",
        encoding="utf-8",
    )
    for name, method in (("deflate", zipfile.ZIP_DEFLATED), ("bzip2", zipfile.ZIP_BZIP2), ("lzma", zipfile.ZIP_LZMA)):
        with zipfile.ZipFile(folder / f"{name}.zip", "w", method) as archive:
            for member in ("photo.heic", "photo.jpg", "table.pdf", "a.txt"):
                archive.write(folder / member, f"inside/{member}")


def jobs(given: Path, out: Path, ocr: bool):
    """(tool, params) for one run, plus the error code if it has to refuse.

    `out` differs between the two engines. `ocr`: Tesseract is there to use.
    """
    src = lambda name: str(given / name)  # noqa: E731
    to = lambda name: str(out / name)  # noqa: E731
    small = base64.b64encode((given / "small.png").read_bytes()).decode()
    box = {"page": 0, "x_pct": 0.1, "y_pct": 0.1, "w_pct": 0.3, "h_pct": 0.1}

    yield "pdf.info", {"input": src("table.pdf")}
    yield "pdf.info", {"input": src("locked.pdf")}, "ENCRYPTED_PDF"
    yield "pdf.info", {"input": src("photo.jpg")}, "CORRUPT_PDF"
    yield "pdf.info", {"input": src("not there.pdf")}, "FILE_NOT_FOUND"
    yield "pdf.merge", {"inputs": [{"path": src("table.pdf")}, {"path": src("fonts.pdf")}], "output": to("merged.pdf")}
    yield "pdf.split", {"input": to("merged.pdf"), "mode": "every", "every": 1, "output_dir": to("split"), "base_name": "s"}
    yield "pdf.organize", {"input": src("table.pdf"), "output": to("organized.pdf"), "order": [1, 0], "rotations": {"0": 90}}
    for name in ("fonts", "scan"):
        for level in ("lossless", "balanced", "strong"):
            yield "pdf.compress", {"input": src(f"{name}.pdf"), "output": to(f"{name}-{level}.pdf"), "level": level}
        yield "pdf.to_img", {"input": src(f"{name}.pdf"), "output_dir": to("pages"), "format": "png", "dpi": 100, "base_name": name}
        yield "pdf.pdfa", {"input": src(f"{name}.pdf"), "output": to(f"{name}-pdfa.pdf")}
    yield "pdf.sign", {"input": src("table.pdf"), "output": to("signed.pdf"), "elements": [
        {**box, "kind": "signature", "image_b64": small},
        {**box, "y_pct": 0.6, "kind": "date", "text": "Dec 23, 2026", "font_size": 14, "color": "#1d4ed8"},
    ]}
    yield "pdf.protect", {"input": src("table.pdf"), "output": to("protected.pdf"), "mode": "protect", "password": PASSWORD}
    yield "pdf.protect", {"input": to("protected.pdf"), "output": to("unlocked.pdf"), "mode": "unlock", "password": PASSWORD}
    yield "pdf.protect", {"input": to("protected.pdf"), "output": to("no.pdf"), "mode": "unlock", "password": "wrong"}, "WRONG_PASSWORD"
    yield "pdf.watermark", {"input": src("table.pdf"), "output": to("text-mark.pdf"), "mode": "watermark", "pages": "all", "watermark": {
        "content": "text", "text": "DRAFT café", "font_size": 48, "color": "#888888", "opacity": 0.35, "rotation": 45, "placement": "tiled"}}
    yield "pdf.watermark", {"input": src("table.pdf"), "output": to("image-mark.pdf"), "mode": "watermark", "pages": "first", "watermark": {
        "content": "image", "image_b64": small, "opacity": 0.35, "rotation": 45, "placement": "single"}}
    yield "pdf.watermark", {"input": src("table.pdf"), "output": to("numbers.pdf"), "mode": "page_numbers", "pages": "all", "page_numbers": {
        "position": "bottom-center", "format": "n-of-total", "start": 1, "font_size": 11, "color": "#000000"}}
    yield "pdf.watermark", {"input": src("table.pdf"), "output": to("stamp.pdf"), "mode": "stamp", "pages": "all", "stamp": {
        "content": "text", "text": "APPROVED", "position": "bottom-right", "font_size": 24}}
    for mode in ("visual", "true"):
        yield "pdf.redact", {"input": src("table.pdf"), "output": to(f"redact-{mode}.pdf"), "mode": mode, "boxes": [box]}
    yield "pdf.crop", {"input": src("table.pdf"), "output": to("cropped.pdf"), "margins": {"top": 10, "right": 5, "bottom": 5, "left": 0}}
    yield "pdf.flatten", {"input": src("table.pdf"), "output": to("flat.pdf")}
    yield "pdf.clean", {"input": src("scan.pdf"), "output": to("clean.pdf")}
    yield "pdf.repair", {"input": src("table.pdf"), "output": to("repaired.pdf")}
    yield "pdf.ocr", {"input": src("scan.pdf"), "output": to("ocr.pdf")}, None if ocr else "TESSERACT_MISSING"
    yield "pdf.ocr", {"input": src("table.pdf"), "output": to("no.pdf")}, "ALREADY_HAS_TEXT"
    for name, refusal in (("table", None), ("owner-locked", None), ("locked", "ENCRYPTED_PDF"), ("scan", "NO_TABLES_FOUND")):
        yield "pdf.to_excel", {"input": src(f"{name}.pdf"), "output": to(f"{name}.xlsx")}, refusal
    pictures = [src(n) for n in ("photo.heic", "photo.webp", "photo.bmp", "grey.tif", "palette.gif", "small.png")]
    yield "img.convert", {"inputs": pictures, "output_dir": to("jpg"), "format": "jpg", "quality": 85, "strip_metadata": False}
    yield "img.convert", {"inputs": pictures[:1], "output_dir": to("png"), "format": "png"}
    yield "img.convert", {"inputs": pictures[:1], "output_dir": to("webp"), "format": "webp", "resize": {"mode": "max", "max_px": 400}}
    yield "img.to_pdf", {"inputs": [src("photo.heic"), src("photo.jpg")], "output": to("images.pdf"), "page_size": "a4"}
    for mode in ("color", "enhanced", "bw"):
        yield "scan.to_pdf", {"inputs": [src("photo.jpg")], "output": to(f"scan-{mode}.pdf"), "mode": mode, "page_size": "a4"}
    for kind in ("txt", "csv", "html"):
        yield f"{kind}.to_pdf", {"inputs": [src(f"a.{kind}")], "output_dir": to(kind), "page_size": "a4"}
    yield "txt.to_pdf", {"inputs": [src("a.txt")], "output_dir": to("mono"), "page_size": "letter", "font": "mono"}
    for name in ("deflate", "bzip2", "lzma"):
        yield "zip.to_pdf", {"input": src(f"{name}.zip"), "output": to(f"{name}.pdf"), "page_size": "a4"}
        yield "zip.extract", {"input": src(f"{name}.zip"), "mode": "folder", "output_dir": to("unzipped")}


def run(command: list[str], todo: list[tuple], out: Path, env: dict) -> list[tuple[str, dict]]:
    replies = []
    out.mkdir()
    with open(out.with_suffix(".log"), "w", encoding="utf-8") as log:
        engine = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=log, env=env, encoding="utf-8")
        for number, (op, params, *_) in enumerate(todo):
            if "output_dir" in params:
                Path(params["output_dir"]).mkdir(exist_ok=True)
            engine.stdin.write(json.dumps({"id": str(number), "op": op, "params": params}) + "\n")
            engine.stdin.flush()
            for line in engine.stdout:
                reply = json.loads(line)
                if reply["type"] != "progress":
                    break
            else:
                sys.exit(f"{command[-1]} stopped during {op}:\n{out.with_suffix('.log').read_text(encoding='utf-8')}")
            replies.append((op, reply))
        engine.stdin.close()
        engine.wait(timeout=30)
    return replies


def draw(pdf: Path, ghostscript: str) -> list[Path]:
    pages = pdf.with_name(pdf.name + ".pages")
    pages.mkdir()
    subprocess.run(
        [ghostscript, "-q", "-dSAFER", "-dBATCH", "-dNOPAUSE", "-sDEVICE=png16m", "-r60", f"-sPDFPassword={PASSWORD}",
         f"-sOutputFile={pages / '%d.png'}", str(pdf)],
        check=True, stdout=subprocess.DEVNULL,
    )
    return sorted(pages.iterdir())


def cells(workbook: Path) -> list:
    return [(sheet.title, [[cell.value for cell in row] for row in sheet.iter_rows()]) for sheet in openpyxl.load_workbook(workbook)]


def same(a: Path, b: Path, ghostscript: str) -> bool:
    if not b.is_file():
        return False
    if a.read_bytes() == b.read_bytes():
        return True
    if a.suffix in IMAGES:
        with Image.open(a) as x, Image.open(b) as y:
            return x.size == y.size and ImageChops.difference(x.convert("RGB"), y.convert("RGB")).getbbox() is None
    if a.suffix == ".xlsx":
        return cells(a) == cells(b)
    if a.suffix == ".pdf":
        x, y = draw(a, ghostscript), draw(b, ghostscript)
        return len(x) == len(y) and all(same(i, j, ghostscript) for i, j in zip(x, y))
    return False


def shipped_twice(folder: Path) -> list[str]:
    """Big files with the same contents: a library copied to two places."""
    seen, twice = {}, []
    for path in sorted(folder.rglob("*")):
        if path.is_file() and path.stat().st_size > 100_000:
            digest = hashlib.sha256(path.read_bytes()).digest()
            if digest in seen:
                twice.append(f"{path.relative_to(folder)} is also {seen[digest]}")
            seen.setdefault(digest, path.relative_to(folder))
    return twice


def outcome(reply: dict) -> tuple:
    return reply["type"], reply.get("code"), (reply.get("data") or {}).get("engine")


def main() -> None:
    engine = Path(sys.argv[1]).resolve()
    ghostscript = find_ghostscript()
    tested_env = dict(os.environ)
    # Inside the app, vendor/ sits next to the engine's folder and the engine
    # finds it. A freshly frozen one is not in an app yet, so it is told.
    if not (engine.parent.parent / "vendor").is_dir():
        tested_env["ILOATHEPDF_GS"] = ghostscript
        tesseract = root / "vendor" / "tesseract" / "tesseract"
        if tesseract.is_file():
            tested_env["ILOATHEPDF_TESSERACT"] = str(tesseract)

    problems = shipped_twice(engine.parent)
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        work = Path(tmp).resolve()
        given = work / "in"
        given.mkdir()
        make_inputs(given)
        try:
            ocr = bool(find_tesseract())
        except OpError:  # only the Linux app has it so far
            ocr = False
        todo = {side: list(jobs(given, work / side, ocr)) for side in ("source", "packaged")}
        untested = set(source_engine.DISPATCH) - {op for op, *_ in todo["source"]}
        if untested:
            sys.exit(f"no job here for: {', '.join(sorted(untested))}")

        with ThreadPoolExecutor(4) as pool:
            expected = pool.submit(run, [sys.executable, str(root / "sidecar" / "main.py")], todo["source"], work / "source", dict(os.environ))
            actual = pool.submit(run, [str(engine)], todo["packaged"], work / "packaged", tested_env)
            replies = list(zip(expected.result(), actual.result()))
            refusals = [(*rest, None)[0] for _, _, *rest in todo["source"]]
            for ((op, wanted), (_, got)), refusal in zip(replies, refusals, strict=True):
                # Both run the same Ghostscript and Tesseract: agreeing is not enough.
                if wanted.get("code") != refusal:
                    problems.append(f"{op}: {wanted.get('code')} even from source, expected {refusal}. {wanted.get('message', '')}")
                elif outcome(wanted) != outcome(got):
                    problems.append(f"{op}: {outcome(wanted)} from source, {outcome(got)} packaged. {got.get('message', '')}")

            files = [path for path in sorted((work / "source").rglob("*")) if path.is_file()]
            results = pool.map(lambda path: same(path, work / "packaged" / path.relative_to(work / "source"), ghostscript), files)
            problems += [f"{path.relative_to(work / 'source')} differs" for path, ok in zip(files, results) if not ok]

    if problems:
        sys.exit("The packaged engine is not the same as the source:\n  " + "\n  ".join(problems))
    refused = sorted({f"{op} {got['code']}" for _, (op, got) in replies if got["type"] == "error"})
    print(f"{len(source_engine.DISPATCH)} tools, {len(replies)} jobs, {len(files)} files: same as the source.")
    print("Refused by both, as they should: " + ", ".join(refused))


if __name__ == "__main__":
    main()
