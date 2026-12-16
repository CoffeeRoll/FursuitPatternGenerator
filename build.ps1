# Builds the static web app into client/dist (Windows PowerShell).
#
#   .\build.ps1             install packages, lint, test and build
#   .\build.ps1 -SkipTests  install packages and build only
#   .\build.ps1 -Serve      build, then serve the site locally and open it in the browser
#
# Requires Node 20+. Serve client/dist from any static host. Opening client\dist\index.html
# straight from disk does not work: browsers block the app's scripts on file:// pages.
param([switch]$SkipTests, [switch]$Serve)
$ErrorActionPreference = 'Stop'

function Invoke-Step([string]$Title, [string[]]$NpmArgs) {
  Write-Host "==> $Title"
  & npm @NpmArgs
  if ($LASTEXITCODE -ne 0) { throw "$Title failed (npm $($NpmArgs -join ' '))" }
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js 20 or newer is required: https://nodejs.org' }
$major = [int]((node --version).TrimStart('v').Split('.')[0])
if ($major -lt 20) { throw "Node.js 20 or newer is required (found $(node --version))." }

Push-Location (Join-Path $PSScriptRoot 'client')
try {
  Invoke-Step 'Installing packages' @('ci')
  if (-not $SkipTests) {
    Invoke-Step 'Linting' @('run', 'lint')
    Invoke-Step 'Testing' @('test')
  }
  Invoke-Step 'Building' @('run', 'build')
  Write-Host '==> Done: the site is in client\dist'
  if ($Serve) {
    Write-Host '==> Serving at http://localhost:4173 (Ctrl+C to stop)'
    # Start Vite directly: PowerShell drops the '--' in 'npm run preview -- --port ...', so npm
    # would swallow the options and Vite would take the port number for its root folder.
    & node (Join-Path 'node_modules' 'vite/bin/vite.js') preview --port 4173 --open
    if ($LASTEXITCODE -ne 0) { throw "Preview server failed (exit code $LASTEXITCODE)" }
  }
}
finally {
  Pop-Location
}
