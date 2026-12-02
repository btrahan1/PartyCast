<#
.SYNOPSIS
    Cleanly stops PartyCast (port 3000) and optionally stops Local Qwen 27B (port 8081).
#>
Write-Host ""
Write-Host "  Stopping PartyCast Server (port 3000)..." -ForegroundColor Yellow

$conns = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue
if ($conns) {
    foreach ($c in $conns) {
        Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue
    }
    Write-Host "  [OK] PartyCast Server stopped." -ForegroundColor Green
} else {
    Write-Host "  [--] PartyCast Server was not running." -ForegroundColor DarkGray
}

$ans = Read-Host "  Also stop Local Qwen 27B LLM Server on port 8081? (y/N)"
if ($ans -match '^[Yy]') {
    $llmConns = Get-NetTCPConnection -LocalPort 8081 -State Listen -ErrorAction SilentlyContinue
    if ($llmConns) {
        foreach ($c in $llmConns) {
            Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue
        }
        Write-Host "  [OK] Local Qwen 27B Server stopped." -ForegroundColor Green
    } else {
        Write-Host "  [--] Local Qwen 27B Server was not running." -ForegroundColor DarkGray
    }
}

Start-Sleep -Seconds 2
