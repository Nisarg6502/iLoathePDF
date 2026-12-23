# Prove a built Windows installer works: install it silently, run every tool with
# the engine and Ghostscript it put on disk, start the app and see its engine
# come up. For a CI machine: it installs for everyone, and needs admin rights.
#
#   powershell -ExecutionPolicy Bypass -File scripts/check-windows-app.ps1 <setup.exe>

param([Parameter(Mandatory)][string]$Installer)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
"{0}: {1:N1} MB" -f (Split-Path -Leaf $Installer), ((Get-Item $Installer).Length / 1MB)

Write-Host "1. Installing..."
$setup = Start-Process $Installer -ArgumentList "/S" -PassThru
if (-not $setup.WaitForExit(180000)) { $setup.Kill(); throw "the installer did not finish in 3 minutes" }
if ($setup.ExitCode -ne 0) { throw "the installer failed with exit code $($setup.ExitCode)" }
$folder = Join-Path $env:ProgramFiles "iLoathePDF"
$engine = Join-Path $folder "sidecar\iloathepdf-sidecar.exe"
if (-not (Test-Path $engine)) { throw "no engine at $engine" }
"{0:N0} MB on disk" -f ((Get-ChildItem $folder -Recurse -File | Measure-Object Length -Sum).Sum / 1MB)

Write-Host "2. Every tool, with the installed engine and Ghostscript..."
& (Join-Path $root ".venv\Scripts\python.exe") (Join-Path $PSScriptRoot "check-frozen-engine.py") $engine
if ($LASTEXITCODE -ne 0) { throw "the installed engine does not do everything the source does" }

Write-Host "3. Starting the app..."
$app = Start-Process (Join-Path $folder "iloathepdf.exe") -PassThru
for ($i = 0; $i -lt 60; $i++) {
    if ($app.HasExited) { throw "the app exited on its own with code $($app.ExitCode)" }
    if (Get-Process iloathepdf-sidecar -ErrorAction SilentlyContinue) { break }
    Start-Sleep 1
}
if ($i -eq 60) { throw "the app is up but its engine is not running" }
# Time for a crash just after the start to show.
Start-Sleep 5
if ($app.HasExited) { throw "the app exited shortly after starting, with code $($app.ExitCode)" }
Write-Host "app and engine running (engine up after about $i s)"
$app.Kill()
Write-Host "installer check passed"
