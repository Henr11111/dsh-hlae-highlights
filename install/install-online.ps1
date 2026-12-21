[CmdletBinding()]
param(
  [string]$Version = "1.3.1-BETA",
  [string]$ProfileDir = "",
  [string]$InstallDir = "",
  [switch]$SkipRuntime,
  [switch]$IncludeOptionalTools
)

# ASCII-only online bootstrap for other Windows x64 devices with DSH already installed.
# Downloads the public BETA portable ZIP and SHA256SUMS.txt from GitHub Releases,
# verifies the archive, extracts it, and runs the bundled install.ps1 in a child PowerShell.
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch {}
$repo = "Henr11111/easy-csdemo-recording"
if ($Version -notmatch '^[0-9A-Za-z.-]+$') { throw "Invalid -Version value." }
$tag = "v$Version"
$asset = "easy-csdemo-recording-$Version-portable-win64.zip"
$base = "https://github.com/$repo/releases/download/$tag"
$work = Join-Path $env:TEMP "dsh-hlae-highlights-online-$Version"
if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force }
New-Item -ItemType Directory -Force -Path $work | Out-Null
$zipPath = Join-Path $work $asset
$sumPath = Join-Path $work "SHA256SUMS.txt"

Write-Host "==> Download $asset from GitHub Releases ($tag)" -ForegroundColor Cyan
Invoke-WebRequest -UseBasicParsing -Uri "$base/$asset" -OutFile $zipPath
Invoke-WebRequest -UseBasicParsing -Uri "$base/SHA256SUMS.txt" -OutFile $sumPath
$line = Get-Content -LiteralPath $sumPath | Where-Object { $_ -match [regex]::Escape($asset) } | Select-Object -First 1
if (-not $line) { throw "SHA256SUMS.txt does not contain $asset." }
$expected = (($line -split '\s+')[0]).ToLowerInvariant()
if ($expected -notmatch '^[0-9a-f]{64}$') { throw "Invalid SHA-256 entry in SHA256SUMS.txt." }
$actual = (Get-FileHash -Algorithm SHA256 -LiteralPath $zipPath).Hash.ToLowerInvariant()
if ($actual -ne $expected) {
  throw "SHA-256 mismatch for $asset. Expected $expected, got $actual. File kept at $zipPath"
}
Write-Host "    SHA-256 verified: $actual" -ForegroundColor Green

$extractRoot = Join-Path $work "extract"
Expand-Archive -LiteralPath $zipPath -DestinationPath $extractRoot -Force
$packageRoot = Join-Path $extractRoot "easy-csdemo-recording-$Version"
$installer = Join-Path $packageRoot "install.ps1"
if (-not (Test-Path -LiteralPath $installer)) { throw "The portable ZIP does not contain install.ps1 at the expected path." }
$forwardArgs = @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", $installer)
if ($ProfileDir) { $forwardArgs += @("-ProfileDir", $ProfileDir) }
if ($InstallDir) { $forwardArgs += @("-InstallDir", $InstallDir) }
if ($SkipRuntime) { $forwardArgs += "-SkipRuntime" }
if (-not $IncludeOptionalTools) { $forwardArgs += "-SkipTools" }

Write-Host "==> Run bundled installer" -ForegroundColor Cyan
& powershell.exe @forwardArgs
if ($LASTEXITCODE -ne 0) { throw "Bundled installer exited with code $LASTEXITCODE. Files kept at $work for diagnosis." }
Remove-Item -LiteralPath $work -Recurse -Force
Write-Host ""
Write-Host "EASY CSDEMO RECORDING $Version installed. Close DSH completely and start it again." -ForegroundColor Green
Write-Host "Open Plugins -> EASY CSDEMO RECORDING BETA. Optional Watt Toolkit / Thunder were not installed by this default run."
