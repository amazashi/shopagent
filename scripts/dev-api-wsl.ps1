# Start NestJS API inside WSL2 (avoids Windows localhost MySQL conflict).
param(
  [ValidateSet('dev', 'prod')]
  [string]$Mode = 'dev',
  [string]$Distro = 'Ubuntu-24.04'
)

$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$Drive = $Root.Substring(0, 1).ToLower()
$Tail = ($Root.Substring(3) -replace '\\', '/')
$WslRoot = "/mnt/$Drive/$Tail"

$cmd = if ($Mode -eq 'prod') {
  "npm run start:prod --workspace=@shopagent/api"
} else {
  "npm run start:dev --workspace=@shopagent/api"
}

wsl -d $Distro -e bash -lc "cd '$WslRoot' && $cmd"
