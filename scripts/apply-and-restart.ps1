$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$InstallScript = Join-Path $ScriptDir "install.mjs"
$ExePath = Join-Path $env:LOCALAPPDATA "Programs\antigravity\Antigravity.exe"

Write-Host "[1/3] Stopping Antigravity..."
Get-Process -Name "Antigravity" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
for ($i = 0; $i -lt 20; $i++) {
  if (-not (Get-Process -Name "Antigravity" -ErrorAction SilentlyContinue)) { break }
  Start-Sleep -Milliseconds 500
}

Write-Host "[2/3] Applying zh-CN localization..."
node $InstallScript
if ($LASTEXITCODE -ne 0) {
  Write-Host "Install failed with exit code $LASTEXITCODE" -ForegroundColor Red
  exit $LASTEXITCODE
}

Write-Host "[3/3] Starting Antigravity..."
if (Test-Path $ExePath) {
  Start-Process -FilePath $ExePath
}
