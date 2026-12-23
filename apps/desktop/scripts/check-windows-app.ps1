# Prove a built Windows installer works, on a CI machine (it installs for
# everyone, so it needs admin rights):
#
#  1. it updates an older version the way the app does it, while that is open,
#     and leaves none of the old files behind; and if a file is in use for
#     good, it gives up without changing anything;
#  2. the installed engine and Ghostscript do every job the source does;
#  3. the app starts, stays up and starts its engine;
#  4. it uninstalls completely, and installs on a clean system.
#
#   powershell -ExecutionPolicy Bypass -File scripts/check-windows-app.ps1 <setup.exe> <older setup.exe>

param([Parameter(Mandatory)][string]$Installer, [Parameter(Mandatory)][string]$Older)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$folder = Join-Path $env:ProgramFiles "iLoathePDF"

function Get-SetupExitCode([string]$File, [string[]]$Options) {
    $setup = Start-Process $File -ArgumentList $Options -PassThru
    $null = $setup.Handle  # without this, ExitCode stays empty
    if (-not $setup.WaitForExit(180000)) { $setup.Kill(); throw "$File did not finish in 3 minutes" }
    $setup.ExitCode
}

function Invoke-Setup([string]$File, [string[]]$Options) {
    $code = Get-SetupExitCode $File $Options
    if ($code -ne 0) { throw "$File failed with exit code $code" }
}

function Start-App {
    $app = Start-Process (Join-Path $folder "iloathepdf.exe") -PassThru
    $null = $app.Handle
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
    $app
}

function Get-Files([string]$Path) {
    Get-ChildItem $Path -Recurse -File | ForEach-Object { "$($_.FullName.Substring($Path.Length)) $($_.Length)" }
}

# Exactly the files that were built: nothing missing, nothing left over.
function Test-Files {
    $pairs = @{ "sidecar" = "build\sidecar\iloathepdf-sidecar"; "vendor" = "vendor" }
    foreach ($name in $pairs.Keys) {
        $built = @(Get-Files (Join-Path $root $pairs[$name]))
        $installed = @(Get-Files (Join-Path $folder $name))
        $different = @(Compare-Object $built $installed)
        if ($different) {
            $different | Select-Object -First 40 | Format-Table -AutoSize | Out-String | Write-Host
            throw "$($different.Count) files in $name are not the ones that were built (=> means left over)"
        }
        Write-Host "$name has exactly the $($built.Count) files that were built"
    }
}

"{0}: {1:N1} MB (older: {2:N1} MB)" -f (Split-Path -Leaf $Installer), ((Get-Item $Installer).Length / 1MB), ((Get-Item $Older).Length / 1MB)

Write-Host "1. Updating the older version while it is open..."
Invoke-Setup $Older @("/S")
$before = @(Get-Files $folder)
foreach ($name in "sidecar\iloathepdf-sidecar.exe", "vendor\ghostscript\bin\gswin64c.exe") {
    $inUse = [IO.File]::Open((Join-Path $folder $name), "Open", "Read", "Read")
    try { $code = Get-SetupExitCode $Installer @("/S", "/UPDATE") } finally { $inUse.Close() }
    if ($code -eq 0) { throw "it installed although $name was in use" }
    if (Compare-Object $before @(Get-Files $folder)) { throw "it gave up because $name was in use, but changed files first" }
    Write-Host "gave up without changing anything while $name was in use"
}
$null = Start-App
Invoke-Setup $Installer @("/S", "/UPDATE")
Test-Files
"{0:N0} MB on disk" -f ((Get-ChildItem $folder -Recurse -File | Measure-Object Length -Sum).Sum / 1MB)

Write-Host "2. Every tool, with the installed engine and Ghostscript..."
& (Join-Path $root ".venv\Scripts\python.exe") (Join-Path $PSScriptRoot "check-frozen-engine.py") (Join-Path $folder "sidecar\iloathepdf-sidecar.exe")
if ($LASTEXITCODE -ne 0) { throw "the installed engine does not do everything the source does" }

Write-Host "3. Starting the app..."
$app = Start-App
$app.Kill()
$app.WaitForExit()
for ($i = 0; $i -lt 20 -and (Get-Process iloathepdf-sidecar -ErrorAction SilentlyContinue); $i++) { Start-Sleep 1 }

Write-Host "4. Uninstalling, then installing on a clean system..."
# The uninstaller hands over to a copy of itself and returns at once.
Invoke-Setup (Join-Path $folder "uninstall.exe") @("/S")
for ($i = 0; $i -lt 60 -and (Test-Path $folder); $i++) { Start-Sleep 1 }
if (Test-Path $folder) {
    Get-ChildItem $folder -Recurse | Select-Object -First 40 -ExpandProperty FullName | Write-Host
    throw "uninstalling left files behind"
}
Invoke-Setup $Installer @("/S")
Test-Files
Write-Host "installer check passed"
