# iLoathePDF

<p align="center">
  <b>PDF and image tools that never upload your files.</b><br>
  Merge, split, compress, sign, redact, OCR and convert, entirely on your own machine.
</p>

<p align="center">
  <a href="https://github.com/Nisarg6502/iLoathePDF/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/Nisarg6502/iLoathePDF/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://github.com/Nisarg6502/iLoathePDF/actions/workflows/security.yml"><img alt="Security" src="https://github.com/Nisarg6502/iLoathePDF/actions/workflows/security.yml/badge.svg"></a>
  <a href="https://github.com/Nisarg6502/iLoathePDF/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/Nisarg6502/iLoathePDF"></a>
  <a href="https://github.com/Nisarg6502/iLoathePDF/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/Nisarg6502/iLoathePDF/total"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
  <a href="https://iloathepdf.com/"><img alt="Web app" src="https://img.shields.io/badge/web%20app-live-brightgreen"></a>
</p>

<p align="center">
  <a href="https://iloathepdf.com/"><b>Try the web app</b></a> ·
  <a href="https://iloathepdf.com/download"><b>Download for Windows, Mac or Linux</b></a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="SECURITY.md">Security</a>
</p>

<p align="center">
  <img alt="iLoathePDF desktop app, dark theme, showing the list of tools" src="docs/images/desktop-home-dark.png" width="820">
</p>

## Why this exists

The tools that do this well (iLovePDF, SmallPDF, and friends) are websites,
so every file you feed them gets uploaded to someone else's server. That's
fine for a holiday photo. It's not fine for an Aadhaar card, a PAN card, a
signed contract, or anything else you'd rather not hand to a stranger's
backend. iLoathePDF does the same jobs with the same quality of interface,
without the upload — as a desktop app for Windows, macOS and Linux that is offline unless you opt in to an update check, and
as a website that processes files client-side and never sends them anywhere.

| | Typical online PDF sites | iLoathePDF |
| --- | --- | --- |
| Your file is uploaded to a server | Yes | **Never** |
| Works offline | No | **Yes** (desktop app) |
| Account or sign-up | Often | **None** |
| Daily limits, watermarks, paywall | Common | **None, it's free and MIT licensed** |
| You can check what it does | No | **Yes, the code is here, and the web app shows a live request counter** |

### Don't take our word for it

- **Web app:** open DevTools → Network, drop a file and run a tool. No request
  carries your file, and the page's own request counter stays flat.
- **Desktop app:** the document engine has no networking code at all. The one
  network feature, an update check, is off until you switch it on in Settings,
  and it sends nothing about you or your files. See [SECURITY.md](SECURITY.md)
  for the full model.

## Install

**Desktop (Windows 10/11, 64-bit):** download the installer from the
[latest release](https://github.com/Nisarg6502/iLoathePDF/releases/latest) and
run it. The installer isn't code-signed yet, so Windows SmartScreen may say
"Windows protected your PC". Choose **More info → Run anyway**. Each release is
built by [GitHub Actions](.github/workflows/release-desktop.yml) from the tagged
source, and the app only installs updates signed with the project's key.

**Desktop (macOS 11 or later):** download the disk image for your Mac from the
[download page](https://iloathepdf.com/download?os=mac): Apple silicon (M1 and
later) or Intel. Open it and drag iLoathePDF into Applications. The app is free
and not registered with Apple, so it is signed ad hoc and not notarised: the
first time you open it macOS says it can't check it. Click **Done**, then go to
**System Settings → Privacy & Security** and choose **Open Anyway** (on macOS 14
and earlier, Control-click the app and choose **Open** instead). You only do
this once.
Once it has run, right-click PDFs, images or ZIP files in Finder and open
**Quick Actions** for iLoathePDF's items (switch them off in Settings).

**Desktop (Linux, 64-bit Intel or AMD):** from the
[download page](https://iloathepdf.com/download?os=linux). On Ubuntu 22.04,
Debian 12, Linux Mint 21 or newer take the `.deb` and install it with
`sudo apt install ./iLoathePDF-linux.deb`. On other distributions take the
AppImage, make it executable (`chmod +x iLoathePDF-linux.AppImage`) and run it.
Ghostscript and Tesseract are included. The right-click menu items are not
available on Linux yet.

**Web:** nothing to install. Open <https://iloathepdf.com/>.

## Two ways to run it

| | [Desktop app](apps/desktop) | [Web app](apps/web) |
| --- | --- | --- |
| **Install** | Windows installer, Mac disk image, or Linux `.deb` / AppImage | None — open the link |
| **Engine** | Native Rust + Python + Ghostscript | `pdf-lib` / `pdf.js`, in your browser |
| **File size limits** | Disk-bound | ~200 MB (browser memory) |
| **Batch / whole folders** | Yes | No |
| **Networking code** | One optional update check, off by default; never touches your files | None — verify in DevTools → Network |
| **Compress** | Ghostscript: shrinks photos, fonts and drawings | Shrinks photos and scans; text, fonts and drawings are kept as they are |
| **HEIC → JPG** | Yes | Preview badge (decoder not wired up yet) |
| **PDF to Excel** | Yes | No — no client-side library extracts tables well enough |
| **PDF to PDF/A** | Yes (Ghostscript) | No — needs Ghostscript |
| **Compress images** | No | Yes |

Both share the same rule: your files never leave the machine they're opened
on. Pick whichever fits — there's no reason to pick only one.

## The twenty-four tools

| Tool | What it does |
| --- | --- |
| Merge PDF | Combine PDFs in the order you choose, with page ranges per file |
| Split PDF | Cut into ranges, chop every N pages, extract or delete a selection |
| Organize pages | Reorder, rotate and drop pages on a page canvas |
| Sign & Fill | Draw or upload a signature, add text, dates and initials, or mark the page up with highlights and boxes |
| Protect & Unlock PDF | Add or remove a password that's required to open the file |
| Watermark, Page Numbers & Stamp | Add a repeating watermark, sequential page numbers, or a fixed stamp to every page |
| Redact PDF | Black out sensitive text, photos or signatures — visually or for good |
| OCR → Searchable PDF | Add an invisible, searchable text layer to a scanned PDF |
| PDF to Excel | Extract tables into a real, editable spreadsheet — desktop only |
| Compress PDF | Lossless, Balanced or Strong, with the size trade-off shown |
| PDF to images | Render pages to PNG or JPG at a chosen DPI |
| Images to PDF | Scans and photos into one PDF, one image per page |
| Convert images | PNG, JPG and WebP any direction — and HEIC off an iPhone |
| Crop PDF | Trim the margins off every page, or just the pages you pick |
| Flatten PDF | Bake form fields and annotations into the page so they can't be edited |
| Remove hidden data | Strip the author, app details, earlier saved versions, attached files, scripts and the camera details and GPS location inside photos, leaving the visible page untouched |
| Repair PDF | Rebuild a damaged PDF that won't open, or opens with errors, into a clean file |
| PDF to PDF/A | Convert to PDF/A-2b for archiving — desktop only, best-effort (not run through a validator) |
| PDF Reader | Scroll, zoom and search a PDF without leaving the app |
| PDF Scanner | Clean up photos of paper (enhanced, or black and white that ignores shadows) into one PDF |
| TXT to PDF | Plain-text files to PDFs, one per file |
| CSV to PDF | A CSV laid out as a table, header repeated on every page |
| HTML to PDF | Simple HTML pages — headings, lists, tables — to PDFs |
| ZIP to PDF | The images, PDFs and text files inside a ZIP, joined into one PDF |

On the web app, the HEIC direction of Convert Images carries a visible
**Preview** badge: real files go in and real processing happens, but the
output isn't yet full quality — see the table above. PDF to Excel and PDF
to PDF/A are desktop only — no client-side library extracts tables well enough,
and PDF/A needs Ghostscript — so they show on the web as disabled cards
pointing to the download. Every other tool is live in both the desktop app and
the browser, with a few differences worth knowing:

- **Text to PDF (TXT, CSV, HTML, ZIP):** the web app draws English, Hindi,
  Marathi and Kannada in full (conjuncts and vowel signs shaped properly), plus
  accented Latin letters such as Ł or ā, loading Noto fonts only when a file
  needs them. Other scripts (Arabic, Chinese, emoji, Tamil and the rest) become
  `?` and the result says how many. The desktop app uses a system font with
  wider coverage, but it doesn't shape Indian scripts yet.
- **PDF Reader:** the web reader has a selectable text layer and highlights
  search hits; the desktop reader draws pages as images, so it can search but
  not select text.
- **PDF Scanner:** the web app can scan with a camera; the desktop app takes
  image files.
- **PDF to PDF/A** is best-effort — Ghostscript produces PDF/A-2b, but the
  result hasn't been checked with a validator such as veraPDF.

## Recipes

Four fixed, curated multi-step chains over the tools above — drop a file,
pick a recipe, get the final result, with no per-step configuration:
**Merge → Compress**, **Scan to Searchable PDF** (Images to PDF → OCR →
Compress), **Flatten PDF** (PDF to Images → Images to PDF), and
**Merge → Extract Tables** (desktop only, since it ends in PDF to Excel).
Recipes aren't a general pipeline builder and aren't counted among the
twenty-four tools above — they're compositions of existing tools, reusing each
one's own default settings.

## How it's built

```
Desktop:
  React UI  ──tauri invoke──▶  Rust core  ──JSON lines over stdio──▶  Python engine
     ▲                            │                                        │
     └───── job://progress ───────┘◀────── progress / result events ───────┘

Web:
  React UI  ──File API──▶  in-memory bytes  ──pdf-lib / pdf.js──▶  Blob  ──▶  download
```

- **Desktop** — React 19, TypeScript, Tailwind v4, Motion, self-hosted fonts,
  shipped via Tauri 2 with a custom title bar and NSIS installer. The engine
  is a long-lived Python process (pikepdf, Pillow, pillow-heif, img2pdf,
  Ghostscript) speaking newline-delimited JSON, frozen with PyInstaller.
- **Web** — React 19, TypeScript, Tailwind v4, React Router, deployed to
  GitHub Pages at [iloathepdf.com](https://iloathepdf.com/) (custom domain,
  served from the root; `apps/web/public/CNAME` holds the domain). Every tool
  page follows the same shell: drop a file, set options, run, get a result —
  and a live request counter proves the site makes no network calls after the
  page loads.
- **Languages**: English, Spanish, French, Hindi, Marathi and Kannada, in
  both apps, from one shared set of translation files in
  [`packages/i18n`](packages/i18n/README.md). Pick a language in the website's
  header or in the desktop app's Settings; the desktop installer also asks on
  its first screen (English, Spanish, French or Hindi, the ones Windows'
  installer system supports). Only the chosen language is
  loaded, and translations never come from another server.

Design decisions and the reasoning behind them live in each app's own
`SPECS.md`; the write-up of how the web app itself was designed and built is
in [`docs/archive/specs`](docs/archive/specs) and
[`docs/archive/plans`](docs/archive/plans).

## Repo layout

```
iLoathePDF/
├── apps/
│   ├── desktop/   the Windows, macOS and Linux app — see apps/desktop/README.md
│   └── web/       the website — see apps/web
├── packages/
│   └── i18n/      interface translations shared by both apps
├── docs/          images, plus archived design specs and plans
└── .github/       CI, security scanning, release automation, templates
```

## Getting set up

```bash
npm install   # installs both apps/desktop and apps/web (npm workspaces)
```

Then see each app's own README for how to run and build it:

- [`apps/desktop/README.md`](apps/desktop/README.md) — requires Node 22,
  Python 3.11, Rust with the MSVC toolchain, and Ghostscript.
- [`apps/web`](apps/web) — `npm run dev --workspace=apps/web` and open the
  printed local URL. The OCR tool needs its `tesseract.js` worker, core (WASM)
  and English language files vendored locally under `apps/web/public/tesseract/`
  (gitignored, not committed — the app never fetches them from a CDN at
  runtime, matching its no-network guarantee). After `npm install`, copy them
  in:

  ```bash
  mkdir -p apps/web/public/tesseract/core apps/web/public/tesseract/lang
  cp node_modules/tesseract.js/dist/worker.min.js apps/web/public/tesseract/
  cp node_modules/tesseract.js-core/tesseract-core-simd-lstm.{js,wasm,wasm.js} node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.{js,wasm,wasm.js} node_modules/tesseract.js-core/tesseract-core-lstm.{js,wasm,wasm.js} apps/web/public/tesseract/core/
  gzip -k -c vendor/tesseract/tessdata/eng.traineddata > apps/web/public/tesseract/lang/eng.traineddata.gz
  ```

  All three LSTM builds are needed: `corePath` is a directory, and
  `tesseract.js` feature-detects which one to load at runtime (only the
  `-lstm` variants, since this tool always uses OEM `LSTM_ONLY`) — relaxed-SIMD
  for a browser that supports it (current Chrome), plain SIMD for one that
  doesn't, and the plain `tesseract-core-lstm.*` build (no SIMD at all) for a
  browser with no WASM SIMD support whatsoever (older Safari/Firefox, or SIMD
  disabled by policy). Missing any one of the three 404s for exactly the
  browsers that would have picked it. Keep `tesseract.js-core`'s explicit
  version in `apps/web/package.json` in sync with whatever `tesseract.js`
  itself depends on (check
  `node_modules/tesseract.js/package.json`'s own `tesseract.js-core` range)
  so this isn't vendoring a different, possibly incomplete build than the
  one npm actually resolves.

  (The last line reuses the same `eng.traineddata` the desktop app vendors —
  see `apps/desktop/HANDOVER.md`. If that file isn't present yet, source
  `eng.traineddata` from the Tesseract project's own `tessdata` release
  instead and gzip it the same way.)

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first, and
please report security problems privately as described in
[SECURITY.md](SECURITY.md). Everyone taking part follows the
[Code of Conduct](CODE_OF_CONDUCT.md).

`main` is built through pull requests, and CI has to pass:

```bash
git switch -c my-change
git push -u origin my-change
gh pr create --fill
```

Direct pushes to `main` are blocked by a local hook rather than GitHub's
branch protection (which needs a paid plan or a public repo to configure —
this repo is public, but the hook is kept as a belt-and-suspenders):

```bash
git config core.hooksPath .githooks
```

## License

Code in this repository is [MIT licensed](LICENSE).

That covers the code iLoathePDF's own authors wrote — it does **not**
relicense the third-party pieces the desktop app bundles into its installer,
which keep their own terms regardless of this repo's license:

- **Ghostscript** — AGPL-3.0. Distributing a build that includes it carries
  AGPL obligations. See [`apps/desktop/SPECS.md`](apps/desktop/SPECS.md#licensing)
  before redistributing a compiled installer.
- **pikepdf** — MPL-2.0
- **img2pdf** — LGPL-3.0

The web app's dependencies (`pdf-lib`, `pdf.js`, React, etc.) are all
permissively licensed (MIT/Apache-2.0) and impose no extra obligations.

The full list, with versions and where to get the source of the copyleft
components, is in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
