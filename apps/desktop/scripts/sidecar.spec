# -*- mode: python -*-
"""PyInstaller recipe for the document engine, on every system.

Run by build-sidecar.ps1 (Windows) and build-sidecar.sh (macOS, Linux), which
then prove that the result does every job the source does
(check-frozen-engine.py). Three things here keep the download small, and none
of them removes anything the engine uses:

* only what runs is collected (no loose copies of the Python source, and no
  libraries that are imported somewhere but never called);
* nothing is compressed in advance: the installer compresses everything again,
  far better, and cannot squeeze what is already squeezed;
* every shared library is there once (see `one_copy_each`).
"""

import gzip
import os
import sys
from pathlib import Path

from PyInstaller.archive import writers
from PyInstaller.utils.hooks import collect_data_files, collect_dynamic_libs, collect_submodules, copy_metadata

scripts = Path(SPECPATH)
sidecar = scripts.parent / "sidecar"
work = Path(workpath)

# The build scripts set PYINSTALLER_ZLIB_COMPRESSION_LEVEL=0, which PyInstaller
# reads on import. Checked, because forgetting it only shows as a bigger file.
if writers.ZlibArchiveWriter._COMPRESSION_LEVEL != 0:
    raise SystemExit("set PYINSTALLER_ZLIB_COMPRESSION_LEVEL=0 (build-sidecar.ps1 and build-sidecar.sh do)")

# Tools are imported by name when first used (main.py, DISPATCH), which
# PyInstaller cannot see.
hidden = [f"ops.{path.stem}" for path in (sidecar / "ops").glob("*.py") if path.stem != "__init__"]
hidden += ["PIL.Image", "PIL.ImageOps", "img2pdf"]
# Imported from inside pikepdf's compiled core, so just as invisible.
hidden += ["secrets"]
# Small standard modules that libraries reach for only on some paths.
hidden += ["concurrent.futures", "ctypes", "difflib", "hmac", "multiprocessing", "optparse", "pkgutil", "queue", "uuid"]

datas, binaries = copy_metadata("img2pdf"), []
for package, distribution in {
    "pikepdf": "pikepdf",
    "pillow_heif": "pillow-heif",
    "reportlab": "reportlab",
    "pdfplumber": "pdfplumber",
    "pdfminer": "pdfminer.six",
    "openpyxl": "openpyxl",
}.items():
    hidden += collect_submodules(package)
    datas += collect_data_files(package, excludes=["**/*.pyi", "**/py.typed"])
    binaries += collect_dynamic_libs(package)
    datas += copy_metadata(distribution)

excluded = [
    # Imported at the top of pdfminer and pdfplumber, never called by the
    # engine. sidecar_stubs.py stands in for them.
    "cryptography",
    "cffi",
    "_cffi_backend",
    "pypdfium2",
    "pypdfium2_raw",
    # Optional extras of Pillow, ReportLab and lxml: Tk windows, .avif files,
    # source code highlighting, XML-to-object mapping, web pages.
    "tkinter",
    "_tkinter",
    "PIL.ImageTk",
    "PIL._avif",
    "pygments",
    "lxml.objectify",
    "lxml.html",
    "lxml.isoschematron",
    # The engine never opens a connection, and Python hashes without OpenSSL.
    "ssl",
    "_ssl",
    "_hashlib",
    # For people at a terminal, and for running tests.
    "readline",
    "curses",
    "_curses",
    "unittest",
    "doctest",
    "pydoc",
    "pydoc_data",
    "setuptools",
    "pkg_resources",
    "pytest",
    "_pytest",
]


def one_copy_each(entries):
    """Drop the second copy of every shared library (macOS and Linux).

    Libraries that come with a wheel sit in its own folder (pillow.libs/,
    PIL/.dylibs/), and PyInstaller links to each from the top level. The app
    bundler copies what a link points to, so every one would ship twice.

    Which copy the loader needs differs. On Linux the wheel's own paths lead to
    its folder. On macOS PyInstaller rewrites those paths to the top level.
    """
    if sys.platform == "win32":
        return entries

    def in_wheel(dest):
        return ".libs/" in dest or ".dylibs/" in dest

    def in_framework(dest):
        return Path(dest).parts[0].endswith(".framework")

    real = {dest: (src, kind) for dest, src, kind in entries if kind != "SYMLINK"}
    # top-level name -> the real file it stands for
    twins = {Path(dest).name: dest for dest in real if in_wheel(dest) and Path(dest).name in real}
    twins.update(
        {dest: target for dest, target, kind in entries if kind == "SYMLINK" and target in real and (in_wheel(target) or in_framework(target))}
    )
    if sys.platform != "darwin":
        return [entry for entry in entries if entry[0] not in twins]

    # Python itself is a framework there, and its top-level name is what gets loaded.
    return [
        entry
        for entry in entries
        if entry[0] not in twins and not in_framework(entry[0]) and not (in_wheel(entry[0]) and Path(entry[0]).name in twins)
    ] + [(name, *real[target]) for name, target in twins.items()]


def stored(entries):
    """Repack pdfminer's Chinese, Japanese and Korean tables without compression."""
    folder = work / "cmap"
    folder.mkdir(parents=True, exist_ok=True)
    out = []
    for dest, src, kind in entries:
        if dest.endswith(".pickle.gz"):
            copy = folder / Path(dest).name
            copy.write_bytes(gzip.compress(gzip.decompress(Path(src).read_bytes()), compresslevel=0, mtime=0))
            src = str(copy)
        out.append((dest, src, kind))
    return out


a = Analysis(
    [str(sidecar / "main.py")],
    pathex=[str(sidecar)],
    binaries=binaries,
    datas=datas,
    hiddenimports=hidden,
    runtime_hooks=[str(scripts / "sidecar_stubs.py")],
    excludes=excluded,
    # LGPL: whoever has the app must be able to swap it for their own copy, so
    # it stays a plain file (THIRD_PARTY_NOTICES.md).
    module_collection_mode={"img2pdf": "py"},
)

files = one_copy_each(a.binaries + a.datas)
binary_kinds = {"BINARY", "EXTENSION"}
a.binaries = [entry for entry in files if entry[2] in binary_kinds]
a.datas = stored([entry for entry in files if entry[2] not in binary_kinds])

exe = EXE(
    PYZ(a.pure),
    a.scripts,
    [],
    exclude_binaries=True,  # one folder, not one file: see SPECS.md
    name="iloathepdf-sidecar",
    console=True,
)
COLLECT(exe, a.binaries, a.datas, name="iloathepdf-sidecar")
