"""Stand-ins for two libraries the packaged engine leaves out (sidecar.spec).

pdfminer imports `cryptography` and pdfplumber imports `pypdfium2` at the top
of a module, so both have to be importable. The engine calls neither:

* cryptography decrypts PDFs. pikepdf has already done that before pdfminer
  sees the file (ops/pdf_to_excel.py).
* pypdfium2 draws pages for pdfplumber's debugging pictures. Ghostscript draws
  every page this app shows.

PyInstaller runs this before main.py. If a library update starts to use either
one, the call fails loudly and check-frozen-engine.py stops the build.
"""

import sys
import types


class _LeftOut:
    def __init__(self, name):
        self._name = name

    def __call__(self, *_args, **_kwargs):
        raise RuntimeError(f"{self._name} is not part of the packaged engine")

    def __getattr__(self, attribute):
        raise RuntimeError(f"{self._name}.{attribute} is not part of the packaged engine")


def _module(name, *members):
    module = types.ModuleType(name)
    module.__path__ = []
    for member in members:
        setattr(module, member, _LeftOut(f"{name}.{member}"))
    sys.modules[name] = module


_module("cryptography")
_module("cryptography.hazmat")
_module("cryptography.hazmat.backends", "default_backend")
_module("cryptography.hazmat.primitives")
_module("cryptography.hazmat.primitives.ciphers", "Cipher", "algorithms", "modes")
_module("pypdfium2", "PdfDocument")
