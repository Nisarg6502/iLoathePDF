# Put a trimmed Ghostscript into vendor/ghostscript/ (Windows). The macOS and
# Linux twin, build-ghostscript.sh, compiles the same version from source.
#
#   powershell -ExecutionPolicy Bypass -File scripts/vendor-ghostscript.ps1

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"  # its progress bar slows the download down

$url = "https://github.com/ArtifexSoftware/ghostpdl-downloads/releases/download/gs10071/gs10071w64.exe"
$expectedHash = "3A4C28D0AAC47AA7CCCD35A5932C55110376E9DBD966898DDE388B7FABA444A4"

$vendor = Join-Path (Split-Path -Parent $PSScriptRoot) "vendor\ghostscript"
$installer = Join-Path ([System.IO.Path]::GetTempPath()) "gs-installer.exe"
Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $installer
$actualHash = (Get-FileHash $installer -Algorithm SHA256).Hash
if ($actualHash -ne $expectedHash) {
    throw "Ghostscript installer hash mismatch. Expected $expectedHash, got $actualHash"
}

# The NSIS installer's /S silent flag does not reliably suppress every prompt
# on a headless CI runner (a run on 2026-09-04 hung for 2+ hours with -Wait
# never returning, no error, no output). 7-Zip can extract an NSIS installer's
# payload directly, like any other archive, which sidesteps installer UI logic
# entirely rather than trying to silence it.
& "C:\Program Files\7-Zip\7z.exe" x $installer "-o$vendor" -y
if ($LASTEXITCODE -ne 0) { throw "7z extraction of the Ghostscript installer failed with exit code $LASTEXITCODE" }
Remove-Item $installer

& (Join-Path $PSScriptRoot "prune-ghostscript.ps1") -GsDir $vendor
