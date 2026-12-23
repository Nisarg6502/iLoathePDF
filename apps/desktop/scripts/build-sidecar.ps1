# Freeze the Python document engine into build/sidecar/iloathepdf-sidecar/,
# which tauri.conf.json ships as the app resource "sidecar/", and prove it works.
#
# --onedir, deliberately: --onefile re-extracts to %TEMP% on every launch and
# is a frequent Windows Defender false positive. See SPECS.md.
#
#   powershell -ExecutionPolicy Bypass -File scripts/build-sidecar.ps1

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$python = Join-Path $root ".venv\Scripts\python.exe"
$dist = Join-Path $root "build\sidecar"
$work = Join-Path $root "build\pyinstaller"

if (-not (Test-Path $python)) {
    throw "venv not found at $python. Create it with: python -m venv .venv"
}

Write-Host "Freezing the document engine..." -ForegroundColor Cyan

# What goes in, and what stays out: sidecar.spec.
$env:PYINSTALLER_ZLIB_COMPRESSION_LEVEL = "0"
& $python -m PyInstaller --noconfirm --distpath $dist --workpath $work (Join-Path $PSScriptRoot "sidecar.spec")

if ($LASTEXITCODE -ne 0) { throw "PyInstaller failed with exit code $LASTEXITCODE" }

$exe = Join-Path $dist "iloathepdf-sidecar\iloathepdf-sidecar.exe"
if (-not (Test-Path $exe)) { throw "expected executable not produced at $exe" }

Write-Host "Checking every tool in the frozen engine..." -ForegroundColor Cyan
& $python (Join-Path $PSScriptRoot "check-frozen-engine.py") $exe
if ($LASTEXITCODE -ne 0) { throw "the frozen engine does not do everything the source does" }

$size = "{0:N0}" -f ((Get-ChildItem $dist -Recurse | Measure-Object -Property Length -Sum).Sum / 1MB)
Write-Host "Engine built and answering: $exe ($size MB)" -ForegroundColor Green
