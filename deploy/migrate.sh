#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [[ ! -f apps/api/.env ]]; then
  echo "Missing apps/api/.env" >&2
  exit 1
fi

DOTENV_CONFIG_PATH=apps/api/.env node -r dotenv/config scripts/db-apply.mjs migrate
