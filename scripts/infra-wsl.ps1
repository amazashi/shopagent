# Run docker compose via WSL2 (when Docker Desktop is not in Windows PATH).
param(
  [ValidateSet('up', 'down', 'ps', 'pull')]
  [string]$Action = 'up',
  [string]$Distro = 'Ubuntu-24.04'
)

$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$Drive = $Root.Substring(0, 1).ToLower()
$Tail = ($Root.Substring(3) -replace '\\', '/')
$WslRoot = "/mnt/$Drive/$Tail"

switch ($Action) {
  'up'   { wsl -d $Distro -e bash -lc "cd '$WslRoot' && docker compose -f infra/docker-compose.yml up -d" }
  'down' { wsl -d $Distro -e bash -lc "cd '$WslRoot' && docker compose -f infra/docker-compose.yml down" }
  'ps'   { wsl -d $Distro -e bash -lc "cd '$WslRoot' && docker compose -f infra/docker-compose.yml ps" }
  'pull' { wsl -d $Distro -e bash -lc "bash '$WslRoot/scripts/infra-pull-images.sh'" }
}
