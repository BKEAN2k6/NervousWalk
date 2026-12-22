<#
.SYNOPSIS
  Launch NervousWalk V1 Demo (FastAPI backend on :8000 + Vite React dashboard on :5173).
.DESCRIPTION
  Portable launcher. Python resolution order:
    1. $env:NERVOUSWALK_PYTHON (optional override for a shared CUDA venv)
    2. Repo-root .venv\Scripts\python.exe
    3. backend\.venv\Scripts\python.exe
    4. System python on PATH
  If PowerShell blocks script execution, run:
    powershell -ExecutionPolicy Bypass -File .\start_demo.ps1
#>
$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$BackendDir = Join-Path $RepoRoot "backend"
$WebDir = Join-Path $RepoRoot "web"

$EnvPy = $env:NERVOUSWALK_PYTHON
$RootVenvPy = Join-Path $RepoRoot ".venv\Scripts\python.exe"
$LocalVenvPy = Join-Path $BackendDir ".venv\Scripts\python.exe"

if ($EnvPy -and (Test-Path $EnvPy)) {
    $PythonExe = $EnvPy
    $PyLabel = "NERVOUSWALK_PYTHON ($EnvPy)"
} elseif (Test-Path $RootVenvPy) {
    $PythonExe = $RootVenvPy
    $PyLabel = "Repo root venv ($RootVenvPy)"
} elseif (Test-Path $LocalVenvPy) {
    $PythonExe = $LocalVenvPy
    $PyLabel = "Local backend venv ($LocalVenvPy)"
} else {
    $PythonExe = "python"
    $PyLabel = "System python (tip: create backend\.venv and install backend\requirements.txt + ai\requirements.txt)"
}

Write-Host "Starting NervousWalk V1 Demo..." -ForegroundColor Cyan
Write-Host "  Python   : $PyLabel"
Write-Host "  Backend  : http://localhost:8000  (docs: http://localhost:8000/docs)"
Write-Host "  Frontend : http://localhost:5173"
Write-Host "  Note     : Simulation / IMU values remain labeled MOCK / PLACEHOLDER unless real ESP32 streams." -ForegroundColor Yellow

if (-not (Test-Path (Join-Path $WebDir "node_modules"))) {
    Write-Host "Installing web dependencies (npm install)..." -ForegroundColor Yellow
    Push-Location $WebDir
    try {
        npm install
    } finally {
        Pop-Location
    }
}

$BackendProc = Start-Process -FilePath $PythonExe `
    -ArgumentList @("-m", "uvicorn", "app.main:app", "--reload", "--port", "8000") `
    -WorkingDirectory $BackendDir `
    -NoNewWindow -PassThru

$FrontendProc = Start-Process -FilePath "npm.cmd" `
    -ArgumentList @("run", "dev") `
    -WorkingDirectory $WebDir `
    -NoNewWindow -PassThru

Write-Host "Press Ctrl+C to stop both Backend and Frontend." -ForegroundColor Green

try {
    Wait-Process -Id @($BackendProc.Id, $FrontendProc.Id)
} finally {
    if ($BackendProc -and -not $BackendProc.HasExited) {
        Stop-Process -Id $BackendProc.Id -Force -ErrorAction SilentlyContinue
    }
    if ($FrontendProc -and -not $FrontendProc.HasExited) {
        Stop-Process -Id $FrontendProc.Id -Force -ErrorAction SilentlyContinue
    }
    Write-Host "Stopped NervousWalk demo processes." -ForegroundColor Cyan
}
