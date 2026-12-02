"""Tests for pdf.clean (Remove hidden data) and pdf.repair."""
from __future__ import annotations

import io
import re

import pikepdf
import pytest

from ops import pdf_clean, pdf_repair
from ops._common import OpError, has_ghostscript, noop_progress


def _jpeg_with_gps() -> bytes:
    from PIL import Image

    img = Image.new("RGB", (32, 24), (10, 120, 200))
    exif = Image.Exif()
    exif[0x010F] = "PhoneMaker"  # Make
    exif[0x8825] = {1: "N", 2: (12.0, 58.0, 0.0), 3: "E", 4: (77.0, 35.0, 0.0)}
    buf = io.BytesIO()
    img.save(buf, "JPEG", exif=exif.tobytes(), comment=b"secret comment")
    return buf.getvalue()


def _dirty_pdf(path, make_pdf):
    """A PDF carrying every kind of hidden data the op removes, plus visible
    things it must keep (a web link, a bookmark-style GoTo)."""
    src = make_pdf("dirty-src", pages=2)
    with pikepdf.open(str(src)) as pdf:
        pdf.trailer.Info = pdf.make_indirect(pikepdf.Dictionary(Author="Jane Doe", Creator="Secret App 3"))
        pdf.Root.Metadata = pdf.make_stream(b"<x:xmpmeta>author Jane</x:xmpmeta>", Type=pikepdf.Name.Metadata, Subtype=pikepdf.Name.XML)
        attachment = pdf.make_stream(b"payroll data")
        filespec = pikepdf.Dictionary(Type=pikepdf.Name.Filespec, F="payroll.csv", EF=pikepdf.Dictionary(F=attachment))
        js = pikepdf.Dictionary(S=pikepdf.Name.JavaScript, JS="app.alert('hi')")
        pdf.Root.Names = pikepdf.Dictionary(
            EmbeddedFiles=pikepdf.Dictionary(Names=pikepdf.Array(["payroll.csv", filespec])),
            JavaScript=pikepdf.Dictionary(Names=pikepdf.Array(["init", js])),
        )
        pdf.Root.OpenAction = pikepdf.Dictionary(S=pikepdf.Name.JavaScript, JS="this.submitForm('http://x')")
        page = pdf.pages[0]
        page.obj.AA = pikepdf.Dictionary(O=pikepdf.Dictionary(S=pikepdf.Name.JavaScript, JS="1"))
        page.obj.PieceInfo = pikepdf.Dictionary(Illustrator=pikepdf.Dictionary(Private=pikepdf.Dictionary()))
        page.obj.Thumb = pdf.make_stream(b"\x00" * 12, Width=2, Height=2, ColorSpace=pikepdf.Name.DeviceRGB, BitsPerComponent=8)
        web_link = pikepdf.Dictionary(
            Type=pikepdf.Name.Annot, Subtype=pikepdf.Name.Link, Rect=[0, 0, 50, 50],
            A=pikepdf.Dictionary(S=pikepdf.Name.URI, URI="https://example.com"),
        )
        js_link = pikepdf.Dictionary(
            Type=pikepdf.Name.Annot, Subtype=pikepdf.Name.Link, Rect=[60, 0, 110, 50],
            A=pikepdf.Dictionary(S=pikepdf.Name.Launch, F="cmd.exe"),
        )
        attach_annot = pikepdf.Dictionary(
            Type=pikepdf.Name.Annot, Subtype=pikepdf.Name.FileAttachment, Rect=[120, 0, 140, 20], FS=filespec,
        )
        page.obj.Annots = pdf.make_indirect(pikepdf.Array([
            pdf.make_indirect(web_link), pdf.make_indirect(js_link), pdf.make_indirect(attach_annot),
        ]))
        jpeg = _jpeg_with_gps()
        image = pdf.make_stream(
            jpeg, Type=pikepdf.Name.XObject, Subtype=pikepdf.Name.Image, Width=32, Height=24,
            ColorSpace=pikepdf.Name.DeviceRGB, BitsPerComponent=8, Filter=pikepdf.Name.DCTDecode,
        )
        pdf.pages[1].obj.Resources.XObject = pikepdf.Dictionary(Photo=image)
        pdf.save(str(path))
    return path


def _append_incremental_update(path) -> None:
    """Save an edit on top, the way Acrobat does: old bytes stay in the file."""
    raw = path.read_bytes()
    with pikepdf.open(str(path)) as pdf:
        size = int(pdf.trailer.Size)
        root = pdf.Root.objgen[0]
    prev = int(re.findall(rb"startxref\s+(\d+)", raw)[-1])
    obj_offset = len(raw)
    body = f"{size} 0 obj\n<< /Author (Edited) >>\nendobj\n".encode()
    xref_offset = obj_offset + len(body)
    xref = f"xref\n{size} 1\n{obj_offset:010d} 00000 n \n".encode()
    trailer = f"trailer\n<< /Size {size + 1} /Root {root} 0 R /Info {size} 0 R /Prev {prev} >>\nstartxref\n{xref_offset}\n%%EOF\n".encode()
    path.write_bytes(raw + body + xref + trailer)


def test_clean_removes_every_kind_of_hidden_data(tmp_path, make_pdf, out_dir):
    src = _dirty_pdf(tmp_path / "dirty.pdf", make_pdf)
    dest = out_dir / "clean.pdf"
    r = pdf_clean.run({"input": str(src), "output": str(dest)}, noop_progress)

    assert r["pages"] == 2
    assert r["info"] is True
    assert r["xmp"] >= 1
    assert r["attachments"] == 2  # the named file and the attachment annotation
    assert r["scripts"] >= 4  # JavaScript tree, OpenAction, page /AA, Launch link
    assert r["app_data"] >= 1 and r["thumbnails"] == 1
    assert r["photos"] == 1 and r["photos_with_location"] == 1

    raw = dest.read_bytes()
    for secret in (b"Jane Doe", b"Secret App", b"payroll", b"app.alert", b"cmd.exe", b"PhoneMaker", b"secret comment", b"Illustrator"):
        assert secret not in raw, secret
    with pikepdf.open(str(dest)) as pdf:
        assert "/Info" not in pdf.trailer
        assert "/Metadata" not in pdf.Root and "/OpenAction" not in pdf.Root
        assert "/EmbeddedFiles" not in pdf.Root.Names and "/JavaScript" not in pdf.Root.Names
        annots = list(pdf.pages[0].Annots)
        assert len(annots) == 2
        assert annots[0].A.URI == "https://example.com"  # visible web link kept
        assert "/A" not in annots[1]  # Launch action dropped, link box kept
        photo = pdf.pages[1].Resources.XObject.Photo
        from PIL import Image

        img = Image.open(io.BytesIO(photo.read_raw_bytes()))
        assert img.size == (32, 24) and not img.getexif()


def test_clean_drops_earlier_versions(tmp_path, make_pdf, out_dir):
    src = _dirty_pdf(tmp_path / "dirty.pdf", make_pdf)
    _append_incremental_update(src)
    r = pdf_clean.run({"input": str(src), "output": str(out_dir / "c.pdf")}, noop_progress)
    assert r["earlier_versions"] == 1
    raw = (out_dir / "c.pdf").read_bytes()
    assert b"Jane Doe" not in raw and b"Edited" not in raw
    assert raw.count(b"%%EOF") == 1


def test_clean_on_a_plain_pdf_finds_nothing(make_pdf, out_dir):
    src = make_pdf("plain", pages=1)
    with pikepdf.open(str(src), allow_overwriting_input=True) as pdf:
        if "/Info" in pdf.trailer:
            del pdf.trailer["/Info"]
        pdf.save(str(src))
    r = pdf_clean.run({"input": str(src), "output": str(out_dir / "c.pdf")}, noop_progress)
    assert not r["info"] and r["xmp"] == 0 and r["attachments"] == 0 and r["scripts"] == 0
    assert r["photos"] == 0 and r["earlier_versions"] == 0


def test_clean_refuses_encrypted(encrypted_pdf, out_dir):
    with pytest.raises(OpError) as e:
        pdf_clean.run({"input": str(encrypted_pdf), "output": str(out_dir / "c.pdf")}, noop_progress)
    assert e.value.code == "ENCRYPTED_PDF"


def test_strip_jpeg_leaves_non_jpeg_alone():
    assert pdf_clean.strip_jpeg(b"not a jpeg") == (b"not a jpeg", False, False)


# --------------------------------------------------------------------------
# repair
# --------------------------------------------------------------------------

def test_repair_rebuilds_a_broken_cross_reference_table(make_pdf, out_dir):
    src = make_pdf("broken", pages=3)
    raw = src.read_bytes()
    # Point startxref at nonsense and wreck the table itself.
    raw = re.sub(rb"startxref\s+\d+", b"startxref\n999999", raw)
    raw = raw.replace(b"xref", b"xxxx", 1)
    src.write_bytes(raw)

    dest = out_dir / "fixed.pdf"
    r = pdf_repair.run({"input": str(src), "output": str(dest)}, noop_progress)
    assert r["engine"] == "qpdf"
    assert r["pages"] == 3
    assert r["problems"] >= 1
    with pikepdf.open(str(dest)) as pdf:
        assert len(pdf.pages) == 3
        assert not pdf.get_warnings()


def test_repair_rebuilds_a_truncated_file(make_pdf, out_dir):
    src = make_pdf("cut", pages=2)
    raw = src.read_bytes()
    src.write_bytes(raw[: raw.rindex(b"xref")])  # lose the table and trailer
    r = pdf_repair.run({"input": str(src), "output": str(out_dir / "f.pdf")}, noop_progress)
    assert r["pages"] == 2 and r["problems"] >= 1


def test_repair_of_a_healthy_file_reports_no_problems(make_pdf, out_dir):
    src = make_pdf("fine", pages=1)
    r = pdf_repair.run({"input": str(src), "output": str(out_dir / "f.pdf")}, noop_progress)
    assert r["engine"] == "qpdf" and r["problems"] == 0 and r["pages"] == 1


def test_repair_refuses_encrypted(encrypted_pdf, out_dir):
    with pytest.raises(OpError) as e:
        pdf_repair.run({"input": str(encrypted_pdf), "output": str(out_dir / "f.pdf")}, noop_progress)
    assert e.value.code == "ENCRYPTED_PDF"


def test_repair_gives_up_on_something_that_is_not_a_pdf(corrupt_pdf, out_dir):
    dest = out_dir / "f.pdf"
    with pytest.raises(OpError) as e:
        pdf_repair.run({"input": str(corrupt_pdf), "output": str(dest)}, noop_progress)
    assert e.value.code == "CORRUPT_PDF"
    assert not dest.exists()


@pytest.mark.skipif(not has_ghostscript(), reason="Ghostscript not installed")
def test_repair_falls_back_to_ghostscript(make_pdf, out_dir, monkeypatch):
    src = make_pdf("gs", pages=2)

    def refuse(*_a, **_k):
        raise pikepdf.PdfError("simulated qpdf failure")

    monkeypatch.setattr(pdf_repair, "_repair_qpdf", refuse)
    r = pdf_repair.run({"input": str(src), "output": str(out_dir / "f.pdf")}, noop_progress)
    assert r["engine"] == "ghostscript" and r["pages"] == 2
