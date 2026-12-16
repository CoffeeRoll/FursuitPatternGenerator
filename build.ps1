# Builds the static web app into client/dist (Windows PowerShell).
#
#   .\build.ps1             install packages, lint, test and build
#   .\build.ps1 -SkipTests  install packages and build only
#
# Requires Node 20+. Serve client/dist from any static host, or preview it with
# `cd client; npm run preview`.
param([switch]$SkipTests)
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
}
finally {
  Pop-Location
}
