# Sidecar protocol (FROZEN CONTRACT)

Newline-delimited JSON over stdin/stdout between the Rust core and the Python
sidecar. **stdout carries protocol messages only** — all logging goes to stderr.

Do not change this file without updating `src/lib/jobs.ts` and every `sidecar/ops/*.py`
in the same commit. Downstream agents code against it and must not edit it.

## Request (Rust -> Python), one JSON object per line

```json
{"id": "j1", "op": "pdf.merge", "params": { }}
```

`id` is a caller-generated unique string. `op` is one of the operations below.

## Responses (Python -> Rust), zero or more progress lines then exactly one terminal line

```json
{"id":"j1","type":"progress","pct":40,"note":"page 4 of 10"}
{"id":"j1","type":"result","data":{ }}
{"id":"j1","type":"error","code":"ENCRYPTED_PDF","message":"human readable","detail":"traceback"}
```

`pct` is 0-100. `result` and `error` are terminal: exactly one is emitted per `id`.

## Error codes

| Code | Meaning |
| --- | --- |
| `BAD_PARAMS` | Missing or malformed params |
| `FILE_NOT_FOUND` | An input path does not exist |
| `ENCRYPTED_PDF` | PDF is password protected |
| `CORRUPT_PDF` | PDF could not be parsed |
| `WRONG_PASSWORD` | Incorrect password given to `pdf.protect` unlock |
| `UNSUPPORTED_FORMAT` | Image/file format not supported |
| `GHOSTSCRIPT_MISSING` | Ghostscript binary not found (compress/rasterise) |
| `TESSERACT_MISSING` | Tesseract binary not found (`pdf.ocr`) |
| `ALREADY_HAS_TEXT` | Input already has selectable text; `pdf.ocr` only accepts scanned/image-only PDFs |
| `NO_TABLES_FOUND` | `pdf.to_excel` found no table on any page; nothing is written |
| `OUTPUT_WRITE_FAILED` | Could not write the output file |
| `ENCRYPTED_ARCHIVE` | ZIP is password protected (`zip.extract`) |
| `CORRUPT_ARCHIVE` | ZIP could not be read, or an entry failed its CRC check (`zip.extract`) |
| `UNSAFE_ARCHIVE` | An entry would land outside the destination: `..`, an absolute path, a drive letter (`zip.extract`) |
| `EMPTY_ARCHIVE` | ZIP has nothing in it to extract (`zip.extract`) |
| `CANCELLED` | Job cancelled by the user |
| `INTERNAL` | Unexpected error; `detail` holds the traceback |

## Operations

### `sys.ping`
params: `{}` -> result: `{"pong": true, "version": "0.1.0", "python": "3.11.3"}`

### `sys.cancel`
params: `{"target": "j1"}` -> result: `{"cancelled": true}`
Sets the cancel flag for job `j1`. That job then terminates with error `CANCELLED`.

### `pdf.info`
params: `{"input": "abs path"}`
result: `{"pages": 12, "encrypted": false, "bytes": 90210, "page_sizes": [[595.0, 842.0]]}`

### `pdf.merge`
params:
```json
{"inputs": [{"path": "a.pdf", "pages": "1-3,5"}, {"path": "b.pdf"}],
 "output": "abs path to merged.pdf"}
```
`pages` is an optional 1-based range spec; omitted or null means all pages.
result: `{"output": "...", "bytes": 128432, "pages": 8}`

### `pdf.split`
params:
```json
{"input": "a.pdf", "mode": "ranges|every|extract|delete",
 "ranges": "1-3,4-6", "every": 2, "pages": "2,5-7",
 "output_dir": "abs dir", "base_name": "a"}
```
- `ranges` -> one output file per comma-separated range (uses `ranges`)
- `every`  -> split into chunks of N pages (uses `every`)
- `extract`-> one output containing only `pages`
- `delete` -> one output with `pages` removed

result: `{"outputs": [{"path": "...", "bytes": 1024, "pages": 3}], "count": 2}`

### `pdf.organize`
params:
```json
{"input": "a.pdf", "output": "out.pdf",
 "order": [0, 2, 1], "rotations": {"0": 90, "2": 180}}
```
`order` is 0-based source page indices in the desired output order (pages absent
from `order` are dropped). `rotations` maps **source** page index (string key,
because JSON) to absolute rotation in degrees: 0, 90, 180 or 270.
result: `{"output": "...", "bytes": 1024, "pages": 3}`

### `pdf.compress`
params:
```json
{"input": "a.pdf", "output": "out.pdf", "level": "lossless|balanced|strong"}
```
`lossless` uses pikepdf stream recompression only. `balanced` and `strong` use
Ghostscript (`/ebook` and `/screen`). If Ghostscript is unavailable, those levels
fail with `GHOSTSCRIPT_MISSING` rather than silently falling back.
result: `{"output": "...", "bytes": 51200, "original_bytes": 204800, "ratio": 0.75, "engine": "ghostscript"}`

### `img.convert`
params:
```json
{"inputs": ["a.heic", "b.png"], "output_dir": "abs dir",
 "format": "jpg|png|webp", "quality": 85,
 "resize": {"mode": "none|max|percent", "max_px": 2000, "percent": 50},
 "strip_metadata": true, "background": "#FFFFFF"}
```
`background` is composited under transparency when the target format has no alpha
(i.e. jpg). EXIF orientation is always applied before saving.
result: `{"outputs": [{"path": "...", "bytes": 1024, "width": 800, "height": 600}], "count": 2}`

### `img.to_pdf`
params:
```json
{"inputs": ["a.jpg", "b.heic"], "output": "out.pdf",
 "page_size": "fit|a4|letter", "orientation": "auto|portrait|landscape",
 "margin_mm": 0}
```
`fit` makes each page exactly the image size. HEIC inputs are transcoded to JPEG
in a temp dir first, because img2pdf only embeds JPEG/PNG losslessly.
result: `{"output": "...", "bytes": 1024, "pages": 2}`

### `pdf.to_img`
params:
```json
{"input": "a.pdf", "output_dir": "abs dir", "format": "png|jpg",
 "dpi": 150, "pages": "1-3", "base_name": "a"}
```
result: `{"outputs": [{"path": "...", "bytes": 1024}], "count": 3}`

### `pdf.sign`
params:
```json
{"input": "a.pdf", "output": "out.pdf",
 "elements": [
   {"page": 0, "kind": "signature", "x_pct": 0.1, "y_pct": 0.8, "w_pct": 0.25, "h_pct": 0.08,
    "image_b64": "iVBORw0KG..."},
   {"page": 0, "kind": "date", "x_pct": 0.5, "y_pct": 0.05, "w_pct": 0.2, "h_pct": 0.04,
    "text": "Sep 5, 2026", "font_size": 14, "color": "#1d4ed8"}
 ]}
```
`kind` is one of `signature`, `initials`, `text`, `date`. `page` is a 0-based
page index. Placement (`x_pct`/`y_pct`/`w_pct`/`h_pct`) is a fraction (0..1)
of that page's own box, top-left origin: `x_pct`/`y_pct` locate the box's
top-left corner, `w_pct`/`h_pct` its size. `signature`/`initials` elements
carry `image_b64` (a base64-encoded PNG, no `data:` prefix) drawn to fill the
box; `text`/`date` elements carry `text`, an absolute `font_size` in points
(defaults to 16, does not scale with page size) and a `color` hex string
(defaults to `#000000`), drawn left-aligned and vertically centered in the
box. Elements are grouped per page and merged on top of that page's existing
content — nothing about the source page is otherwise touched.
result: `{"output": "...", "bytes": 4096, "pages": 2, "elements": 3}`

### `pdf.protect`
params:
```json
{"input": "a.pdf", "output": "out.pdf", "mode": "protect|unlock", "password": "secret"}
```
`protect` sets an AES-256 (R=6) password required to open the PDF, with the
owner password equal to the user password. Rejects an already-encrypted
input with `ENCRYPTED_PDF` -- unlock it first. `unlock` removes password
protection given the correct password; a wrong password fails with
`WRONG_PASSWORD`. `password` must be at least 4 characters (`BAD_PARAMS`
otherwise).
result: `{"output": "...", "bytes": 4096}`

### `pdf.watermark`
params:
```json
{"input": "a.pdf", "output": "out.pdf",
 "mode": "watermark|page_numbers|stamp", "pages": "all|first|1-3,5",
 "watermark": {"content": "text|image", "text": "CONFIDENTIAL", "image_b64": "...",
   "font_size": 48, "color": "#888888", "opacity": 0.35, "rotation": 45, "placement": "single|tiled"},
 "page_numbers": {"position": "bottom-center", "format": "n|page-n|n-of-total",
   "start": 1, "font_size": 11, "color": "#000000"},
 "stamp": {"content": "text|image", "text": "APPROVED", "image_b64": "...",
   "position": "bottom-right", "font_size": 24, "max_width_pct": 0.2}}
```
Only the sub-object matching `mode` is required. `pages` selects which pages
are affected: `all`, `first` (page 1 only), or a page-range spec (see "Page
range spec" below). `watermark` draws either centered once (`placement:
"single"`) or in a fixed 3x4 repeating grid (`"tiled"`), rotated by
`rotation` degrees and faded by `opacity` (0..1). `page_numbers` positions
are one of `top-left, top-center, top-right, bottom-left, bottom-center,
bottom-right`; `format` is `n` ("1"), `page-n` ("Page 1") or `n-of-total`
("1 of 12", where the total is the count of *selected* pages, not the whole
document); numbering starts at `start` on the first selected page and
increments by 1 per selected page. `stamp` positions add three more
(`left`, `center`, `right` -- the middle row) to page numbers' six, and
places identical content on every selected page. `max_width_pct` (stamp
images only) is the image's max width as a fraction of page width, aspect
ratio preserved.
result: `{"output": "...", "bytes": 4096, "pages": 12, "pages_affected": 10}`

### `pdf.redact`
params:
```json
{"input": "a.pdf", "output": "out.pdf", "mode": "visual|true",
 "boxes": [{"page": 0, "x_pct": 0.1, "y_pct": 0.2, "w_pct": 0.3, "h_pct": 0.1}]}
```
`page` is a 0-based page index. Placement (`x_pct`/`y_pct`/`w_pct`/`h_pct`) is
a fraction (0..1) of that page's own box, top-left origin: `x_pct`/`y_pct`
locate the box's top-left corner, `w_pct`/`h_pct` its size. `mode: "visual"`
(the default) draws a black rectangle on top of each box -- the original
page content is untouched underneath. `mode: "true"` rasterizes every page
that received at least one box with Ghostscript and replaces it wholesale,
so nothing under a box -- or anywhere else on that page -- survives in
extractable form; pages with no boxes are never touched. `true` mode rejects
a targeted page whose `/Rotate` is non-default or whose CropBox differs from
its MediaBox with `BAD_PARAMS` (not yet supported -- use `visual` mode, or
rotate the PDF to its default orientation first).
result: `{"output": "...", "bytes": 4096, "pages": 12, "boxes": 3, "mode": "true"}`

### `pdf.crop`
params:
```json
{"input": "a.pdf", "output": "out.pdf", "pages": "1-3,5",
 "margins": {"top": 10, "right": 0, "bottom": 5, "left": 0}}
```
`margins` are percentages (0 to under 100) of the page *as the reader sees
it*, so they follow `/Rotate`. At least one must be above 0, and
`top + bottom` and `left + right` must each stay under 100 (`BAD_PARAMS`
otherwise). `pages` is a page-range spec; omit or leave empty for every page.
The new rectangle is measured from the page's current visible box (CropBox if
present, else MediaBox) and written to both `/MediaBox` and `/CropBox`.
Cropping hides content, it does not remove it -- use `pdf.redact` for that.
result: `{"output": "...", "bytes": 4096, "pages": 12, "pages_cropped": 4}`

### `txt.to_pdf`, `csv.to_pdf`, `html.to_pdf`
params:
```json
{"inputs": ["a.txt", "b.txt"], "output_dir": "C:\\out",
 "page_size": "a4|letter", "orientation": "portrait|landscape|auto",
 "margin_mm": 20, "font": "sans|mono", "font_size": 11}
```
One PDF per input, named `<input stem>.pdf` in `output_dir` (an existing file
is never overwritten: `a (2).pdf`). `font` applies to `txt` only; `font_size`
(6..36) to `txt` and `html`; `orientation: "auto"` only differs from
`portrait` for `csv`, where it picks landscape above six columns. Text files
are decoded as UTF-8 (with or without BOM), falling back to Windows-1252. CSV
delimiters (`, ; tab |`) are sniffed; the first row is the header and repeats
on every page. HTML support is deliberately modest -- headings, paragraphs,
bullet and numbered lists, tables, `pre`, quotes, rules, bold and italic;
scripts, styles and images are ignored. Text is set in the first complete
TrueType family found among the system fonts (Segoe UI, Arial, DejaVu), else
the Bitstream Vera family bundled with reportlab; scripts needing shaping
(Devanagari, Arabic) are not supported. An empty CSV is `UNSUPPORTED_FORMAT`.
result: `{"outputs": [{"path": "...", "bytes": 4096, "pages": 2}], "count": 1}`

### `zip.to_pdf`
params:
```json
{"input": "a.zip", "output": "out.pdf",
 "page_size": "fit|a4|letter", "orientation": "auto|portrait|landscape"}
```
Joins the images, PDFs and `.txt` files inside the archive into one PDF, in
natural filename order across the whole archive. Everything else is skipped
and counted. Entries are never extracted by their archive path (zip slip is
harmless), at most 1000 entries and 500 MB are read, and a password-protected
archive is `ENCRYPTED_PDF`. An archive with nothing usable, or one that is not
a ZIP, is `UNSUPPORTED_FORMAT`.
result: `{"output": "...", "bytes": 4096, "pages": 7, "files": 5, "skipped": 2}`

### `zip.extract`
params:
```json
{"input": "a.zip", "mode": "here|folder", "output_dir": "abs dir (optional)"}
```
Unpacks the archive into `output_dir` (default: the ZIP's own folder).
`folder` puts everything in a new folder named after the ZIP (an archive
whose only top-level item is a folder of that name is not doubled up);
`here` puts the archive's top-level items straight into `output_dir`.
Nothing that exists is overwritten: a taken top-level name becomes
`name (2)`, `name (3)`... and is counted in `renamed`. Every entry is checked
before anything is written: a path that would escape the destination is
`UNSAFE_ARCHIVE`, a password is `ENCRYPTED_ARCHIVE`, a compression method
zipfile cannot read (Deflate64, PPMd...) is `UNSUPPORTED_FORMAT`, and too
little free disk space is `OUTPUT_WRITE_FAILED`. Entries are written to a
hidden staging folder first, so a damaged entry (`CORRUPT_ARCHIVE`) or a
cancel leaves nothing behind. Names are made valid for Windows; symbolic
links are skipped and counted.
result: `{"output": "abs folder (folder) or output_dir (here)",
"outputs": [{"path": "top-level item", "bytes": 1234}], "files": 12,
"folders": 3, "bytes": 1234, "renamed": 0, "skipped": 0}`

### `scan.to_pdf`
params:
```json
{"inputs": ["p1.jpg", "p2.jpg"], "output": "scan.pdf",
 "mode": "color|enhanced|bw", "page_size": "fit|a4|letter",
 "orientation": "auto|portrait|landscape"}
```
Photographed pages, cleaned up and joined into one PDF (one page per image, in
order). `color` passes the images to `img.to_pdf` untouched; `enhanced`
stretches contrast (darkest and brightest 1% clipped); `bw` thresholds each
pixel against the blurred average of its surroundings, so shadows and uneven
light do not turn paper grey. EXIF orientation is honoured. An unreadable image
is `UNSUPPORTED_FORMAT`.
result: `{"output": "...", "bytes": 4096, "pages": 2}`

### `pdf.pdfa`
params: `{"input": "a.pdf", "output": "out.pdf"}`
Converts to PDF/A-2b with Ghostscript (`-dPDFA=2`, sRGB output intent, fonts
embedded, PDF/A XMP written). Best-effort: the result has not been run through
a validator such as veraPDF, and features PDF/A forbids are dropped rather than
rejected (`-dPDFACompatibilityPolicy=1`). Needs Ghostscript's `PDFA_def.ps` and
sRGB profile; without them the op fails with `GHOSTSCRIPT_MISSING`. An
encrypted input is `ENCRYPTED_PDF`.
result: `{"output": "...", "bytes": 4096, "pages": 12, "part": 2, "conformance": "B"}`

### `pdf.flatten`
params: `{"input": "a.pdf", "output": "out.pdf"}`
Gives every form field a fresh appearance stream, merges every visible
annotation into its page content, and drops the `/AcroForm`. Not a rasterise:
text stays text. Link annotations carry no appearance and are left alone.
`flattened` is how many annotations the page `/Annots` arrays lost.
result: `{"output": "...", "bytes": 4096, "pages": 12, "flattened": 3, "had_form": true}`

### `pdf.clean`
params: `{"input": "a.pdf", "output": "out.pdf"}`
Remove hidden data. Drops the document information dictionary and every
`/Metadata` (XMP) stream; attached files (the `EmbeddedFiles` name tree,
`FileAttachment` annotations, `/AF`); the `JavaScript` name tree, every `/AA`
and any action other than GoTo, GoToR, GoToE, URI, Named, Thread,
SetOCGState, Trans, GoTo3DView and Hide (following `/Next`); an XFA form;
`/PieceInfo`, `/LastModified`, page `/Thumb` and `/SpiderInfo`; and the APP1
(EXIF, XMP), APP13 and COM segments of DCT images, without re-encoding them.
The file is written afresh, so earlier revisions left by incremental updates
are gone. Counts are what was found; `earlier_versions` is the number of
incremental updates (the `%%EOF` markers past the first, a linearized file's
extra one excluded). An encrypted input is `ENCRYPTED_PDF`.
result: `{"output": "...", "bytes": 4096, "pages": 12, "info": true, "xmp": 2, "attachments": 1, "scripts": 3, "app_data": 1, "thumbnails": 0, "photos": 4, "photos_with_location": 2, "earlier_versions": 1}`

### `pdf.repair`
params: `{"input": "a.pdf", "output": "out.pdf"}`
Rebuilds a damaged PDF. First qpdf (via pikepdf, with recovery on), which
reconstructs a broken cross-reference table and writes a fresh file;
`problems` is how many warnings it raised doing so (0: nothing was wrong).
If qpdf cannot open or write the file, Ghostscript redraws it into a new PDF
(`engine: "ghostscript"`, form fields may be lost). A Ghostscript result that
draws nothing, or no readable result at all, is `CORRUPT_PDF`; an encrypted
input is `ENCRYPTED_PDF`.
result: `{"output": "...", "bytes": 4096, "pages": 12, "engine": "qpdf", "problems": 2}`

### `pdf.ocr`
params:
```json
{"input": "a.pdf", "output": "out.pdf"}
```
Adds an invisible, searchable text layer to a scanned/image-only PDF. Every
page is rasterized with Ghostscript at 300 DPI and OCR'd with Tesseract
(English only for v1); the recognized text is embedded invisibly behind the
original page image, so the page looks unchanged but becomes selectable and
searchable. Rejects an input that already has extractable text on any page
with `ALREADY_HAS_TEXT` -- OCR is for scans, not native-text PDFs. Fails fast
with `GHOSTSCRIPT_MISSING` / `TESSERACT_MISSING` if either binary can't be
found.
result: `{"output": "...", "bytes": 4096, "pages": 12}`

### `pdf.to_excel`
params:
```json
{"input": "a.pdf", "output": "out.xlsx"}
```
Extracts every table pdfplumber detects into a real, editable .xlsx workbook
-- one worksheet per page that has at least one table, named "Page N"; a
page with no table contributes no worksheet at all. Multiple tables on one
page share that page's single worksheet, separated by one blank row. Fails
with `NO_TABLES_FOUND` if the whole document has no table anywhere -- nothing
is written in that case.
result: `{"output": "...", "bytes": 4096, "sheets": 2}`

## Page range spec

Used by `pages` and `ranges`. 1-based, inclusive. Grammar: comma-separated items,
each either `N` or `A-B` (with `A <= B`). Whitespace ignored. `"1-3,5,8-9"` selects
pages 1,2,3,5,8,9. Out-of-bounds or malformed specs raise `BAD_PARAMS`.
