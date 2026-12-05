<#
.SYNOPSIS
    1-Click PartyCast Launcher - Starts Local Qwen4 35B-A3B AI DM, PartyCast Server, and opens the Living Room TV Stage!
#>
$ErrorActionPreference = "Continue"
$Host.UI.RawUI.WindowTitle = "PartyCast - 1-Click Launcher"

$PartyCastDir = "C:\Projects\PartyCast"
$LlmScript    = "C:\Projects\GMKTec_Setup\start-llm-server.ps1"
$TvUrl        = "http://localhost:3000/tv"

function Test-HttpOk([string]$Url) {
    try {
        $res = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
        return ($res.StatusCode -ge 200 -and $res.StatusCode -lt 300)
    } catch {
        return $false
    }
}

Write-Host ""
Write-Host "  ==============================================" -ForegroundColor Yellow
Write-Host "       PARTYCAST - 3D AI DUNGEON MASTER" -ForegroundColor Cyan
Write-Host "  ==============================================" -ForegroundColor Yellow
Write-Host ""

# 1. Local Qwen4 35B-A3B AI Server (port 8081)
if (Test-HttpOk "http://127.0.0.1:8081/health") {
    Write-Host "  [OK] Local Qwen4 35B-A3B AI DM is already online (port 8081)." -ForegroundColor Green
} elseif (Test-Path $LlmScript) {
    Write-Host "  [..] Starting Local Qwen4 35B-A3B AI DM (minimized)..." -ForegroundColor Cyan
    Start-Process powershell.exe -ArgumentList @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "`"$LlmScript`"", "-Model", "qwen4-35b-a3b", "-SpeculativeMode", "mtp") -WindowStyle Minimized
    $waited = 0
    while ($waited -lt 45) {
        Start-Sleep -Seconds 2
        $waited += 2
        if (Test-HttpOk "http://127.0.0.1:8081/health") {
            Write-Host "  [OK] Local Qwen4 35B-A3B AI DM is online! (${waited}s)" -ForegroundColor Green
            break
        }
        Write-Host "       Waiting for Qwen4 35B-A3B model load... (${waited}s)" -ForegroundColor DarkGray
    }
    if (-not (Test-HttpOk "http://127.0.0.1:8081/health")) {
        Write-Host "  [!!] Qwen4 35B-A3B is still loading in the background - PartyCast will auto-connect when ready!" -ForegroundColor Yellow
    }
} else {
    Write-Host "  [!!] Qwen launcher not found at $LlmScript - running with Smart DM fallback." -ForegroundColor Yellow
}

# 2. PartyCast Game Server (port 3000)
if (Test-HttpOk "http://127.0.0.1:3000/api/health") {
    Write-Host "  [OK] PartyCast Server is already online (port 3000)." -ForegroundColor Green
} else {
    if (-not (Test-Path (Join-Path $PartyCastDir "dist\tv.html"))) {
        Write-Host "  [..] Building PartyCast web bundle..." -ForegroundColor Cyan
        Start-Process cmd.exe -ArgumentList "/c npm run build" -WorkingDirectory $PartyCastDir -Wait -NoNewWindow
    }
    Write-Host "  [..] Starting PartyCast Server (minimized)..." -ForegroundColor Cyan
    Start-Process cmd.exe -ArgumentList "/c npm run server" -WorkingDirectory $PartyCastDir -WindowStyle Minimized

    $waited = 0
    while ($waited -lt 20) {
        Start-Sleep -Seconds 1
        $waited += 1
        if (Test-HttpOk "http://127.0.0.1:3000/api/health") {
            Write-Host "  [OK] PartyCast Server is online! (${waited}s)" -ForegroundColor Green
            break
        }
    }
}

# 3. Fetch LAN Join URL for quick reference
$joinUrl = "http://localhost:3000/play"
try {
    $health = Invoke-RestMethod -Uri "http://127.0.0.1:3000/api/health" -TimeoutSec 2
    if ($health.joinUrl) { $joinUrl = $health.joinUrl }
} catch {}

Write-Host ""
Write-Host "  TV Stage:    $TvUrl" -ForegroundColor White
Write-Host "  Phone Join:  $joinUrl" -ForegroundColor Yellow
Write-Host "  Simulator:   http://localhost:3000/dev" -ForegroundColor DarkCyan
Write-Host ""
Write-Host "  Tip: In Chrome, click Menu (...) -> Cast -> Select your Living Room TV!" -ForegroundColor Gray
Write-Host ""

# 4. Launch Chrome (best for Chromecast!) or fallback to default browser
$chromePaths = @(
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:LocalAppData\Google\Chrome\Application\chrome.exe"
)
$chrome = $chromePaths | Where-Object { Test-Path $_ } | Select-Object -First 1

if ($chrome) {
    Start-Process $chrome -ArgumentList @("--new-window", $TvUrl)
} else {
    Start-Process $TvUrl
}

Start-Sleep -Seconds 3
