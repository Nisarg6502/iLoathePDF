"""Prove a packaged Linux engine works, with nothing but the standard library.

    python3 check-linux-engine.py <path to iloathepdf-sidecar>

Runs a PDF through the bundled Ghostscript (compress, rasterise) and the
bundled Tesseract (OCR), and checks that OCR really found the text.
"""

import json
import subprocess
import sys
import tempfile
from pathlib import Path


def make_pdf(path: Path, text: str) -> None:
    stream = f"BT /F1 40 Tf 72 600 Td ({text}) Tj ET".encode()
    objects = [
        b"<</Type/Catalog/Pages 2 0 R>>",
        b"<</Type/Pages/Kids[3 0 R]/Count 1>>",
        b"<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
        b"<</Length %d>>stream\n%s\nendstream" % (len(stream), stream),
        b"<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
    ]
    out, offsets = b"%PDF-1.4\n", []
    for number, body in enumerate(objects, 1):
        offsets.append(len(out))
        out += b"%d 0 obj\n%s\nendobj\n" % (number, body)
    xref = len(out)
    out += b"xref\n0 6\n0000000000 65535 f \n" + b"".join(b"%010d 00000 n \n" % o for o in offsets)
    out += b"trailer<</Size 6/Root 1 0 R>>\nstartxref\n%d\n%%%%EOF\n" % xref
    path.write_bytes(out)


def main() -> None:
    if sys.argv[1] == "--make-pdf":
        make_pdf(Path(sys.argv[2]), "Hello from Linux")
        return

    engine = subprocess.Popen([sys.argv[1]], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    count = 0

    def ask(op: str, **params) -> dict:
        nonlocal count
        count += 1
        engine.stdin.write(json.dumps({"id": str(count), "op": op, "params": params}) + "\n")
        engine.stdin.flush()
        for line in engine.stdout:
            reply = json.loads(line)
            if reply.get("type") in ("result", "error"):
                print(op, "->", str(reply)[:400])
                return reply
        sys.exit(f"the engine stopped during {op}")

    def must(op: str, **params) -> dict:
        reply = ask(op, **params)
        if reply["type"] != "result":
            sys.exit(f"{op} failed")
        return reply["data"]

    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        source = work / "in.pdf"
        make_pdf(source, "Hello from Linux")

        data = must("pdf.compress", input=str(source), output=str(work / "small.pdf"), level="strong")
        if data.get("engine") != "ghostscript":
            sys.exit("compress did not use Ghostscript")
        must("pdf.pdfa", input=str(source), output=str(work / "a.pdf"))

        # Text -> picture -> "scanned" PDF -> OCR.
        images = must("pdf.to_img", input=str(source), output_dir=str(work), format="png", dpi=150, base_name="page")
        must("img.to_pdf", inputs=[o["path"] for o in images["outputs"]], output=str(work / "scan.pdf"),
             page_size="fit", orientation="auto", margin_mm=0)
        must("pdf.ocr", input=str(work / "scan.pdf"), output=str(work / "ocr.pdf"))
        # The engine refuses a PDF that already has text, which is exactly the
        # proof that OCR added some.
        again = ask("pdf.ocr", input=str(work / "ocr.pdf"), output=str(work / "again.pdf"))
        if again.get("code") != "ALREADY_HAS_TEXT":
            sys.exit("OCR wrote no text")

    engine.stdin.close()
    engine.wait(timeout=30)
    print("engine, Ghostscript and Tesseract all work")


if __name__ == "__main__":
    main()
