<#
.SYNOPSIS
    Launches the AutoHeal full-stack DevOps platform (Backend + Frontend, or Docker Compose stack).
.DESCRIPTION
    By default (-Mode local), starts the FastAPI backend on port 8000 and the Vite React frontend on port 5173.
    Use -Mode docker to launch the full PostgreSQL, Redis, Prometheus, Alertmanager, Grafana, Node Exporter,
    cAdvisor, Backend, and Frontend stack via Docker Compose.
.EXAMPLE
    .\run-autoheal.ps1
.EXAMPLE
    .\run-autoheal.ps1 -Mode docker
.EXAMPLE
    .\run-autoheal.ps1 -OpenBrowser
#>
[CmdletBinding()]
param(
    [ValidateSet("local", "docker")]
    [string]$Mode = "local",

    [switch]$OpenBrowser,

    [switch]$StopDocker
)

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$BackendDir = Join-Path $RootDir "backend"
$FrontendDir = Join-Path $RootDir "frontend"

Write-Host ""
Write-Host "==================================================" -ForegroundColor Cyan
Write-Host "   AUTOHEAL - Predict. Detect. Recover." -ForegroundColor White
Write-Host "==================================================" -ForegroundColor Cyan
Write-Host ""

if ($StopDocker) {
    Write-Host "[Docker] Stopping AutoHeal Docker Compose stack..." -ForegroundColor Yellow
    Push-Location $RootDir
    try {
        docker compose down
    } finally {
        Pop-Location
    }
    exit $LASTEXITCODE
}

if ($Mode -eq "docker") {
    Write-Host "[Docker] Checking Docker daemon..." -ForegroundColor Cyan
    docker info --format "{{.ServerVersion}}" | Out-Null
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Docker daemon is not running. Start Docker Desktop first or run without -Mode docker for local mode."
        exit 1
    }

    $EnvFile = Join-Path $RootDir ".env"
    $EnvExample = Join-Path $RootDir ".env.example"
    if (-not (Test-Path $EnvFile) -and (Test-Path $EnvExample)) {
        Copy-Item $EnvExample $EnvFile
        Write-Host "[Docker] Created .env from .env.example" -ForegroundColor Green
    }

    Write-Host "[Docker] Building and starting all AutoHeal services..." -ForegroundColor Cyan
    Push-Location $RootDir
    try {
        docker compose up --build -d
        if ($LASTEXITCODE -ne 0) {
            exit $LASTEXITCODE
        }
    } finally {
        Pop-Location
    }

    Write-Host ""
    Write-Host "AutoHeal Docker stack is running:" -ForegroundColor Green
    Write-Host "  Dashboard : http://localhost:3000"
    Write-Host "  API Docs  : http://localhost:8000/docs"
    Write-Host "  Prometheus: http://localhost:9090"
    Write-Host "  Grafana   : http://localhost:3001"
    Write-Host "  Stop stack: .\run-autoheal.ps1 -StopDocker"
    if ($OpenBrowser) {
        Start-Process "http://localhost:3000"
    }
    exit 0
}

# Local / Hybrid Mode
# If Docker Desktop is running, ensure Postgres, Redis, Prometheus, Alertmanager, Grafana, Node Exporter & cAdvisor are up
$dockerAvailable = $false
try {
    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    docker info --format "{{.ServerVersion}}" *>$null
    if ($LASTEXITCODE -eq 0) { $dockerAvailable = $true }
} catch {
    $dockerAvailable = $false
} finally {
    $ErrorActionPreference = $prevPref
}

if ($dockerAvailable) {
    Write-Host "[Docker] Ensuring infrastructure stack (Postgres, Redis, Prometheus, Grafana, Alertmanager, Node Exporter, cAdvisor) is running..." -ForegroundColor Cyan
    Push-Location $RootDir
    try {
        docker compose up -d postgres redis prometheus alertmanager grafana node-exporter cadvisor | Out-Null
    } finally {
        Pop-Location
    }
} else {
    Write-Host "[Local] Docker Desktop is not running; launching Backend + Frontend in fast local mode." -ForegroundColor Yellow
}

$VenvPython = Join-Path $BackendDir ".venv\Scripts\python.exe"
$VenvUvicorn = Join-Path $BackendDir ".venv\Scripts\uvicorn.exe"
$VenvPip = Join-Path $BackendDir ".venv\Scripts\pip.exe"

if (-not (Test-Path $VenvPython)) {
    Write-Host "[Setup] Creating Python virtual environment..." -ForegroundColor Yellow
    Push-Location $BackendDir
    try {
        python -m venv .venv
        & $VenvPip install -r requirements.txt
    } finally {
        Pop-Location
    }
}

if (-not (Test-Path (Join-Path $FrontendDir "node_modules"))) {
    Write-Host "[Setup] Installing frontend npm dependencies..." -ForegroundColor Yellow
    Push-Location $FrontendDir
    try {
        npm install
    } finally {
        Pop-Location
    }
}

$BackendProc = $null
$FrontendProc = $null

try {
    Write-Host "[1/2] Starting FastAPI backend on http://127.0.0.1:8000 ..." -ForegroundColor Cyan
    $BackendProc = Start-Process -FilePath $VenvUvicorn `
        -ArgumentList "app.main:app", "--host", "127.0.0.1", "--port", "8000", "--reload" `
        -WorkingDirectory $BackendDir `
        -PassThru `
        -NoNewWindow

    Write-Host "[2/2] Starting Vite frontend on http://localhost:5173 ..." -ForegroundColor Cyan
    $NpmCmd = (Get-Command npm.cmd -ErrorAction Stop).Source
    $FrontendProc = Start-Process -FilePath $NpmCmd `
        -ArgumentList "run", "dev", "--", "--host", "127.0.0.1", "--port", "5173" `
        -WorkingDirectory $FrontendDir `
        -PassThru `
        -NoNewWindow

    # Wait briefly for backend health check
    $ready = $false
    for ($i = 0; $i -lt 20; $i++) {
        Start-Sleep -Milliseconds 500
        try {
            $resp = Invoke-RestMethod -Uri "http://127.0.0.1:8000/health" -TimeoutSec 2
            if ($resp.status -eq "healthy") {
                $ready = $true
                break
            }
        } catch {
            # still booting
        }
    }

    Write-Host ""
    if ($ready) {
        Write-Host "AutoHeal is READY!" -ForegroundColor Green
    } else {
        Write-Host "AutoHeal processes launched (backend still initializing)." -ForegroundColor Yellow
    }
    Write-Host "  Frontend UI : http://localhost:5173" -ForegroundColor White
    Write-Host "  Backend API : http://127.0.0.1:8000/docs" -ForegroundColor White
    Write-Host ""
    Write-Host "Press Ctrl+C to stop both Backend and Frontend." -ForegroundColor DarkGray

    if ($OpenBrowser) {
        Start-Process "http://localhost:5173"
    }

    while (-not $BackendProc.HasExited -and -not $FrontendProc.HasExited) {
        Start-Sleep -Seconds 1
    }
} finally {
    Write-Host ""
    Write-Host "Shutting down AutoHeal services..." -ForegroundColor Yellow
    if ($FrontendProc -and -not $FrontendProc.HasExited) {
        & taskkill /PID $FrontendProc.Id /T /F 2>$null | Out-Null
    }
    if ($BackendProc -and -not $BackendProc.HasExited) {
        & taskkill /PID $BackendProc.Id /T /F 2>$null | Out-Null
    }
    Write-Host "Stopped." -ForegroundColor Green
}
