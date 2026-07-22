# Recover WSL + start ShopAgent Docker (run in PowerShell as Administrator if WSL is stuck)
param(
  [string]$Distro = 'Ubuntu-24.04'
)

$ErrorActionPreference = 'Continue'
$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$Drive = $Root.Substring(0, 1).ToLower()
$Tail = ($Root.Substring(3) -replace '\\', '/')
$WslRoot = "/mnt/$Drive/$Tail"

Write-Host "==> Stopping stuck WSL sessions..."
taskkill /F /IM wsl.exe /T 2>$null | Out-Null
wsl --shutdown 2>$null | Out-Null
Start-Sleep -Seconds 5

Write-Host "==> Probing WSL..."
$probe = wsl -d $Distro -e echo WSL_OK 2>&1
if ($LASTEXITCODE -ne 0 -or $probe -notmatch 'WSL_OK') {
  Write-Host "WSL still not responding. Please:" -ForegroundColor Yellow
  Write-Host "  1) Reboot Windows, OR"
  Write-Host "  2) Open Task Manager -> end 'VmmemWSL' / 'wsl', then rerun this script as Administrator"
  Write-Host "  3) Or open '$Distro' app manually and run:"
  Write-Host "     sudo service docker start"
  Write-Host "     cd $WslRoot && docker compose -f infra/docker-compose.yml up -d"
  exit 1
}

Write-Host "==> Starting docker service in $Distro..."
wsl -d $Distro -e bash -lc "sudo service docker start && docker info --format '{{.ServerVersion}}'" 2>&1
if ($LASTEXITCODE -ne 0) {
  Write-Host "Docker service failed to start inside WSL." -ForegroundColor Red
  exit 1
}

Write-Host "==> docker compose up -d..."
wsl -d $Distro -e bash -lc "cd '$WslRoot' && docker compose -f infra/docker-compose.yml up -d && docker compose -f infra/docker-compose.yml ps" 2>&1
if ($LASTEXITCODE -ne 0) {
  Write-Host "docker compose up failed." -ForegroundColor Red
  exit 1
}

Write-Host "==> Done. Wait ~60s for MySQL healthy, then: npm run tasks:smoke" -ForegroundColor Green
