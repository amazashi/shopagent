# Run SQL migrations/seed via WSL Docker MySQL.
param(
  [ValidateSet('migrate', 'seed', 'reset', 'all', 'verify', 'verify-audit')]
  [string]$Action = 'all',
  [string]$Distro = 'Ubuntu-24.04'
)

$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$Drive = $Root.Substring(0, 1).ToLower()
$Tail = ($Root.Substring(3) -replace '\\', '/')
$WslRoot = "/mnt/$Drive/$Tail"

$mysql = "docker exec -i shopagent-mysql mysql -ushopagent -pshopagent shopagent"

switch ($Action) {
  'migrate' {
    wsl -d $Distro -e bash -lc "cd '$WslRoot' && $mysql < sql_design/migrations/002_full.sql 2>&1 | grep -v Warning || true"
  }
  'seed' {
    wsl -d $Distro -e bash -lc "cd '$WslRoot' && $mysql < sql_design/seed/002_full_seed.sql 2>&1 | grep -v Warning || true"
  }
  'reset' {
    wsl -d $Distro -e bash -lc @"
cd '$WslRoot'
docker exec shopagent-mysql mysql -uroot -pshopagent -e 'DROP DATABASE IF EXISTS shopagent; CREATE DATABASE shopagent CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;'
$mysql < sql_design/migrations/001_mvp.sql
$mysql < sql_design/migrations/002_full.sql
$mysql < sql_design/seed/002_full_seed.sql
"@
  }
  'all' {
    & $MyInvocation.MyCommand.Path migrate
    & $MyInvocation.MyCommand.Path seed
  }
  'verify' {
    wsl -d $Distro -e bash -lc "cd '$WslRoot' && docker exec -i shopagent-mysql mysql -ushopagent -pshopagent shopagent < scripts/db-verify.sql 2>&1 | grep -v Warning"
  }
  'verify-audit' {
    wsl -d $Distro -e bash -lc "cd '$WslRoot' && docker exec -i shopagent-mysql mysql -ushopagent -pshopagent shopagent < scripts/db-verify-audit.sql 2>&1 | grep -v Warning"
  }
}
