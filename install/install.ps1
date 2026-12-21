[CmdletBinding()]
param(
  [string]$ProfileDir = "",
  [string]$InstallDir = "",
  [switch]$SkipTools,
  [switch]$SkipRuntime
)

# EASY CSDEMO RECORDING installer. The script is intentionally ASCII-only so Windows
# PowerShell 5.1 and PowerShell 7 both parse it correctly. See INSTALL_WITH_DSH.md.
$ErrorActionPreference = "Stop"
$packageName = "@local/dsh-hlae-highlights"
$bundleName = "@local/dsh-hlae-highlights"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$sourcePlugin = Join-Path $root "plugin"
$sourceRuntime = Join-Path $root "runtime"
if (-not (Test-Path -LiteralPath (Join-Path $sourcePlugin "package.json"))) {
  # Also allow running directly from a development checkout (plugin/install/install.ps1).
  $devPlugin = Split-Path -Parent $root
  if (Test-Path -LiteralPath (Join-Path $devPlugin "package.json")) {
    $sourcePlugin = $devPlugin
    $sourceRuntime = Join-Path $devPlugin "runtime"
  } else { throw "Release is incomplete: missing plugin/package.json beside install.ps1" }
}
if (-not $InstallDir) { $InstallDir = Join-Path $env:LOCALAPPDATA "dsh-hlae-highlights" }
$InstallDir = [IO.Path]::GetFullPath($InstallDir)
New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
$installedPlugin = Join-Path $InstallDir "plugin"
$installedRuntime = Join-Path $InstallDir "runtime"

function Write-Step([string]$text) { Write-Host "==> $text" -ForegroundColor Cyan }
function Copy-Tree([string]$src, [string]$dst) {
  if ((Test-Path -LiteralPath $dst) -and ($src -ne $dst)) {
    Remove-Item -LiteralPath $dst -Recurse -Force
  }
  if ($src -ne $dst) { Copy-Item -LiteralPath $src -Destination $dst -Recurse -Force }
}
function Find-First([string[]]$candidates) {
  foreach ($candidate in $candidates) {
    if ($candidate -and (Test-Path -LiteralPath $candidate)) { return $candidate }
  }
  return ""
}

Write-Step "Install plugin engine to $installedPlugin"
Copy-Tree $sourcePlugin $installedPlugin

if (-not $SkipRuntime -and (Test-Path -LiteralPath $sourceRuntime)) {
  Write-Step "Install bundled portable runtimes to $installedRuntime (HLAE, FFmpeg, Python, demoparser2)"
  if ($env:DSH_HLAE_RUNTIME -and ([IO.Path]::GetFullPath($env:DSH_HLAE_RUNTIME) -ne [IO.Path]::GetFullPath($installedRuntime))) {
    # An explicit runtime override is supported by the plugin; do not overwrite it.
    Write-Host "    DSH_HLAE_RUNTIME is set; keeping the existing override."
  } else {
    Copy-Tree $sourceRuntime $installedRuntime
  }
  if (Test-Path -LiteralPath (Join-Path $installedRuntime "python\python.exe")) {
    # Remember the portable runtime for future DSH launches and custom install folders.
    [Environment]::SetEnvironmentVariable("DSH_HLAE_RUNTIME", $installedRuntime, "User")
  }
} elseif (-not $SkipRuntime) {
  Write-Warning "The release has no bundled runtime. Run install.ps1 -InstallTools to install missing tools with winget, or set the paths in the workbench."
}
$env:DSH_HLAE_RUNTIME = $installedRuntime

function Test-Watt {
  try { return [bool](Get-AppxPackage -ErrorAction SilentlyContinue | Where-Object { $_.Name -match "Watt|SteamTools" } | Select-Object -First 1) } catch { return $false }
}
function Find-Thunder {
  return Find-First @(
    "C:\Program Files\Thunder\Program\Thunder.exe",
    "C:\Program Files (x86)\Thunder\Program\Thunder.exe",
    (Join-Path $env:LOCALAPPDATA "Programs\Thunder\Program\Thunder.exe"),
    (Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Links\Thunder.exe")
  )
}
function Invoke-Winget([string]$id, [string]$source = "winget") {
  $winget = Get-Command winget.exe -ErrorAction SilentlyContinue
  if (-not $winget) { Write-Warning "winget is unavailable; install it from Microsoft App Installer to enable one-click tool setup."; return $false }
  Write-Step "Install missing tool with winget: $id"
  & $winget.Source install --exact --id $id --source $source --silent --accept-package-agreements --accept-source-agreements
  return ($LASTEXITCODE -eq 0)
}

if (-not $SkipTools) {
  if (-not (Test-Watt)) {
    Write-Host "Watt Toolkit was not detected. Trying the Microsoft Store package..."
    [void](Invoke-Winget "9MTCFHS560NG" "msstore")
  } else { Write-Host "Watt Toolkit: detected" }
  if (-not (Find-Thunder)) {
    Write-Host "Thunder was not detected. Trying the winget package..."
    [void](Invoke-Winget "Thunder.Thunder")
  } else { Write-Host "Thunder: detected" }
}

$runtimeChecks = @{
  HLAE = Find-First @((Join-Path $installedRuntime "hlae\HLAE.exe"), (Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Links\HLAE.exe"))
  FFmpeg = Find-First @((Join-Path $installedRuntime "ffmpeg\ffmpeg.exe"), (Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Links\ffmpeg.exe"))
  Python = Find-First @((Join-Path $installedRuntime "python\python.exe"), (Join-Path $env:LOCALAPPDATA "Programs\Python\Python312\python.exe"), "C:\Python312\python.exe")
  ParserDependencies = Join-Path $installedRuntime "pydeps"
  Thunder = Find-Thunder
}
if (-not $SkipTools) {
  if (-not $runtimeChecks.HLAE) { [void](Invoke-Winget "advancedfx.HLAE") }
  if (-not $runtimeChecks.FFmpeg) { [void](Invoke-Winget "Gyan.FFmpeg") }
  if (-not $runtimeChecks.Python) { [void](Invoke-Winget "Python.Python.3.12") }
}

if (-not $ProfileDir) {
  if ($env:DSH_PROFILE_DIR) { $ProfileDir = $env:DSH_PROFILE_DIR }
  else {
    $profiles = Join-Path $HOME ".dsh\profiles"
    $desktop = Join-Path $profiles "desktop"
    if (Test-Path -LiteralPath (Join-Path $desktop "package.json")) { $ProfileDir = $desktop }
    else {
      $found = @(Get-ChildItem -LiteralPath $profiles -Directory -ErrorAction SilentlyContinue | Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName "package.json") })
      if ($found.Count -eq 1) { $ProfileDir = $found[0].FullName }
      elseif ($found.Count -gt 1) { throw "Multiple DSH profiles found. Re-run with -ProfileDir `"<profile path>`"." }
      else { throw "No DSH profile was found under $profiles. Open DSH once, then re-run or pass -ProfileDir." }
    }
  }
}
$ProfileDir = [IO.Path]::GetFullPath($ProfileDir)
$packageJsonPath = Join-Path $ProfileDir "package.json"
if (-not (Test-Path -LiteralPath $packageJsonPath)) { throw "Not a DSH profile (package.json missing): $ProfileDir" }
Write-Step "Register plugin in DSH profile: $ProfileDir"
$backup = "$packageJsonPath.hlae-backup-" + (Get-Date -Format "yyyyMMdd-HHmmss")
Copy-Item -LiteralPath $packageJsonPath -Destination $backup -Force
$package = Get-Content -LiteralPath $packageJsonPath -Raw -Encoding UTF8 | ConvertFrom-Json
$moduleTarget = Join-Path $ProfileDir "node_modules\@local\dsh-hlae-highlights"
Copy-Tree $installedPlugin $moduleTarget
if (-not $package.PSObject.Properties["dependencies"]) {
  $package | Add-Member -NotePropertyName "dependencies" -NotePropertyValue ([pscustomobject]@{})
}
$fileUrl = "file:" + ($installedPlugin -replace "\\", "/")
$package.dependencies | Add-Member -NotePropertyName $packageName -NotePropertyValue $fileUrl -Force
if (-not $package.PSObject.Properties["dsh"]) {
  $package | Add-Member -NotePropertyName "dsh" -NotePropertyValue ([pscustomobject]@{ profile = [pscustomobject]@{ bundles = @() } })
}
if (-not $package.dsh.PSObject.Properties["profile"]) {
  $package.dsh | Add-Member -NotePropertyName "profile" -NotePropertyValue ([pscustomobject]@{ bundles = @() })
}
$bundles = @($package.dsh.profile.bundles)
if ($bundles -notcontains $bundleName) {
  $package.dsh.profile | Add-Member -NotePropertyName "bundles" -NotePropertyValue @($bundles + $bundleName) -Force
}
# Windows PowerShell 5.1's `Set-Content -Encoding UTF8` writes a BOM. Node/DSH
# reads package.json with JSON.parse, which rejects that BOM and breaks saving
# plugin settings, so always write profile metadata as BOM-free UTF-8.
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$packageText = $package | ConvertTo-Json -Depth 100
[System.IO.File]::WriteAllText($packageJsonPath, $packageText + [Environment]::NewLine, $utf8NoBom)

$manifest = [ordered]@{
  plugin = "dsh-hlae-highlights"
  version = "1.3.0-BETA"
  installedAt = (Get-Date).ToString("o")
  installDir = $InstallDir
  pluginDir = $installedPlugin
  runtimeDir = $installedRuntime
  profileDir = $ProfileDir
  tools = $runtimeChecks
  wattToolkitDetected = (Test-Watt)
  winget = [bool](Get-Command winget.exe -ErrorAction SilentlyContinue)
  profileBackup = $backup
}
$manifestText = $manifest | ConvertTo-Json -Depth 8
[System.IO.File]::WriteAllText((Join-Path $InstallDir "install-manifest.json"), $manifestText + [Environment]::NewLine, $utf8NoBom)

Write-Host ""
Write-Host "Installed. Close DSH completely and start it again (or reload the app) to load the plugin." -ForegroundColor Green
Write-Host "Then open Plugins -> EASY CSDEMO RECORDING. New profiles auto-detect the bundled runtimes."
Write-Host "Manifest: $(Join-Path $InstallDir 'install-manifest.json')"
if (-not $runtimeChecks.HLAE -or -not $runtimeChecks.FFmpeg -or -not $runtimeChecks.Python) {
  Write-Warning "Some optional runtime checks failed. Open the plugin's Recording settings -> Advanced paths and select the installed executables."
}
