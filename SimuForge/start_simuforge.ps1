# SimuForge — Windows Launch Script
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "Starting SimuForge Backend (http://127.0.0.1:8000)..." -ForegroundColor Cyan
$BackendCmd = "Set-Location '$Root\backend'; & '.\.venv\Scripts\uvicorn.exe' app.main:app --reload --port 8000"
Start-Process powershell -ArgumentList "-NoExit", "-Command", $BackendCmd

Write-Host "Starting SimuForge Frontend (http://localhost:5173)..." -ForegroundColor Cyan
$FrontendCmd = "Set-Location '$Root\frontend'; npm run dev"
Start-Process powershell -ArgumentList "-NoExit", "-Command", $FrontendCmd

Write-Host "SimuForge launched. Open http://localhost:5173 in your browser." -ForegroundColor Green
