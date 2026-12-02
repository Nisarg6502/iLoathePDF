"""pdf.clean -- remove the data a PDF carries that nobody sees on the page.
See PROTOCOL.md.

What goes:
  - the document information dictionary (author, title, the app that made it,
    dates) and every XMP metadata stream, document-wide and per object;
  - attached files (the EmbeddedFiles name tree, file-attachment annotations,
    PDF 2.0 associated files);
  - JavaScript and other actions that run or send something on their own:
    the JavaScript name tree, trigger actions (/AA), and JavaScript, Launch,
    SubmitForm, ImportData and similar actions on open, links and fields,
    plus any XFA form (which carries its own scripts);
  - application private data (/PieceInfo -- Illustrator keeps a whole
    editable copy of the artwork there), page thumbnails, web-capture info;
  - camera details, dates and GPS location inside JPEG photos (EXIF, XMP and
    Photoshop segments), without re-encoding the picture;
  - earlier versions of the file: a PDF saved with incremental updates keeps
    every previous revision, deleted text included. Saving afresh writes only
    the objects the current document uses.

Everything you can see stays: page content, links to web pages and within the
document, bookmarks, form fields and their values, comments.
"""
from __future__ import annotations

import re
from pathlib import Path

from ._common import (
    ProgressFn,
    atomic_output,
    existing_file,
    open_pdf,
    require,
    size_of,
)

# Actions that are safe to keep: they move within or between documents, or
# open a web page the reader can see the address of before following.
_SAFE_ACTIONS = {"/GoTo", "/GoToR", "/GoToE", "/URI", "/Named", "/Thread", "/SetOCGState", "/Trans", "/GoTo3DView", "/Hide"}

# Dictionary keys removed wherever they appear.
_DROP_KEYS = ("/Metadata", "/PieceInfo", "/LastModified", "/Thumb", "/AA")


# --------------------------------------------------------------------------
# JPEG segments
# --------------------------------------------------------------------------

def _has_gps(exif: bytes) -> bool:
    """Does an APP1 Exif payload (after 'Exif\\0\\0') carry a GPS IFD?"""
    if len(exif) < 8:
        return False
    order = exif[:2]
    if order == b"II":
        little = True
    elif order == b"MM":
        little = False
    else:
        return False

    def u16(at: int) -> int:
        return int.from_bytes(exif[at:at + 2], "little" if little else "big")

    def u32(at: int) -> int:
        return int.from_bytes(exif[at:at + 4], "little" if little else "big")

    ifd = u32(4)
    if ifd + 2 > len(exif):
        return False
    count = u16(ifd)
    for i in range(count):
        entry = ifd + 2 + i * 12
        if entry + 12 > len(exif):
            break
        if u16(entry) == 0x8825:  # GPSInfo
            return True
    return False


def strip_jpeg(data: bytes) -> tuple[bytes, bool, bool]:
    """Drop EXIF/XMP (APP1), Photoshop/IPTC (APP13) and comment segments.

    Returns (new bytes, whether anything was removed, whether GPS was there).
    The compressed picture is copied byte for byte. Anything that does not
    parse as a JPEG is returned untouched.
    """
    if len(data) < 4 or data[0] != 0xFF or data[1] != 0xD8:
        return data, False, False
    out = bytearray(data[:2])
    pos = 2
    removed = False
    gps = False
    while pos + 4 <= len(data):
        if data[pos] != 0xFF:
            return data, False, False
        marker = data[pos + 1]
        if marker == 0xFF:  # fill byte
            pos += 1
            continue
        if marker == 0xDA or marker == 0xD9:  # start of scan / end of image: copy the rest as is
            out += data[pos:]
            return bytes(out), removed, gps
        if 0xD0 <= marker <= 0xD7 or marker == 0x01:  # markers without a length
            out += data[pos:pos + 2]
            pos += 2
            continue
        length = int.from_bytes(data[pos + 2:pos + 4], "big")
        end = pos + 2 + length
        if length < 2 or end > len(data):
            return data, False, False
        payload = data[pos + 4:end]
        if marker in (0xE1, 0xED, 0xFE):
            removed = True
            if marker == 0xE1 and payload.startswith(b"Exif\x00\x00") and _has_gps(payload[6:]):
                gps = True
        else:
            out += data[pos:end]
        pos = end
    return data, False, False


# --------------------------------------------------------------------------
# helpers
# --------------------------------------------------------------------------

def _is_dict_like(obj) -> bool:
    import pikepdf

    return isinstance(obj, (pikepdf.Dictionary, pikepdf.Stream))


def _action_is_risky(action, seen: set | None = None) -> bool:
    """An action dictionary, following its /Next chain."""
    import pikepdf

    if seen is None:
        seen = set()
    if isinstance(action, pikepdf.Array):
        return any(_action_is_risky(a, seen) for a in action)
    if not _is_dict_like(action):
        return False
    key = action.objgen
    if key != (0, 0):
        if key in seen:
            return False
        seen.add(key)
    kind = str(action.get("/S", ""))
    if kind and kind not in _SAFE_ACTIONS:
        return True
    nxt = action.get("/Next")
    return nxt is not None and _action_is_risky(nxt, seen)


def _count_earlier_versions(raw: bytes) -> int:
    """How many incremental updates were saved on top of the first version."""
    eofs = len(re.findall(rb"%%EOF", raw))
    linearized = b"/Linearized" in raw[:2048]
    return max(0, eofs - 1 - (1 if linearized else 0))


def _name_tree_count(node, depth: int = 0) -> int:
    import pikepdf

    if not _is_dict_like(node) or depth > 32:
        return 0
    total = 0
    names = node.get("/Names")
    if isinstance(names, pikepdf.Array):
        total += len(names) // 2
    kids = node.get("/Kids")
    if isinstance(kids, pikepdf.Array):
        total += sum(_name_tree_count(k, depth + 1) for k in kids)
    return total


# --------------------------------------------------------------------------
# op
# --------------------------------------------------------------------------

def clean(pdf, raw: bytes) -> dict:
    """Clean an open pikepdf.Pdf in place. Returns what was found."""
    import pikepdf

    found = {
        "info": False,
        "xmp": 0,
        "attachments": 0,
        "scripts": 0,
        "app_data": 0,
        "thumbnails": 0,
        "photos": 0,
        "photos_with_location": 0,
        "earlier_versions": _count_earlier_versions(raw),
    }

    info = pdf.trailer.get("/Info")
    if _is_dict_like(info) and len(info.keys()) > 0:
        found["info"] = True
    if "/Info" in pdf.trailer:
        del pdf.trailer["/Info"]

    root = pdf.Root
    names = root.get("/Names")
    if _is_dict_like(names):
        if "/EmbeddedFiles" in names:
            found["attachments"] += _name_tree_count(names.EmbeddedFiles)
            del names["/EmbeddedFiles"]
        if "/JavaScript" in names:
            found["scripts"] += max(1, _name_tree_count(names.JavaScript))
            del names["/JavaScript"]
    for key in ("/AF", "/Collection"):
        if key in root:
            del root[key]
    if "/OpenAction" in root and _action_is_risky(root.OpenAction):
        found["scripts"] += 1
        del root["/OpenAction"]
    acroform = root.get("/AcroForm")
    if _is_dict_like(acroform) and "/XFA" in acroform:
        found["scripts"] += 1
        del acroform["/XFA"]
    if "/SpiderInfo" in root:
        found["app_data"] += 1
        del root["/SpiderInfo"]

    for page in pdf.pages:
        annots = page.obj.get("/Annots")
        if not isinstance(annots, pikepdf.Array):
            continue
        keep = []
        for annot in annots:
            if _is_dict_like(annot) and annot.get("/Subtype") == pikepdf.Name.FileAttachment:
                found["attachments"] += 1
                continue
            keep.append(annot)
        if len(keep) != len(annots):
            page.obj.Annots = pikepdf.Array(keep)

    for obj in pdf.objects:
        if not _is_dict_like(obj):
            continue
        if "/Metadata" in obj:
            found["xmp"] += 1
        if "/PieceInfo" in obj:
            found["app_data"] += 1
        if "/Thumb" in obj:
            found["thumbnails"] += 1
        if "/AA" in obj:
            found["scripts"] += 1
        for key in _DROP_KEYS:
            if key in obj:
                del obj[key]
        if "/A" in obj and _action_is_risky(obj.A):
            found["scripts"] += 1
            del obj["/A"]
        if "/AF" in obj:
            del obj["/AF"]

        if isinstance(obj, pikepdf.Stream) and obj.get("/Subtype") == pikepdf.Name.Image:
            filt = obj.get("/Filter")
            if isinstance(filt, pikepdf.Array) and len(filt) == 1:
                filt = filt[0]
            if filt == pikepdf.Name.DCTDecode:
                data = obj.read_raw_bytes()
                stripped, removed, gps = strip_jpeg(data)
                if removed:
                    found["photos"] += 1
                    if gps:
                        found["photos_with_location"] += 1
                    obj.write(stripped, filter=pikepdf.Name.DCTDecode)

    return found


def run(params: dict, progress: ProgressFn) -> dict:
    src = existing_file(require(params, "input"))
    dest = Path(require(params, "output"))
    progress(5, f"Reading {src.name}")
    raw = src.read_bytes()

    with open_pdf(src) as pdf:
        total = len(pdf.pages)
        progress(30, "Removing hidden data")
        found = clean(pdf, raw)
        progress(85, "Writing a fresh copy")
        with atomic_output(dest) as tmp:
            # A full rewrite keeps only the objects the document still uses,
            # which is what drops earlier versions. No /Info is added back.
            pdf.save(str(tmp), fix_metadata_version=False)

    progress(100, "Done")
    return {"output": str(dest), "bytes": size_of(dest), "pages": total, **found}
