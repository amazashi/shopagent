#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [[ ! -f apps/api/.env ]]; then
  echo "Missing apps/api/.env. Copy deploy/api.env.production.example first." >&2
  exit 1
fi

if [[ "$(node -p 'process.versions.node.split(`.`)[0]')" != "22" ]]; then
  echo "Node.js 22 is required." >&2
  exit 1
fi

npm ci
npm ci --prefix apps/web
npm ci --prefix apps/admin

npm run db:generate
npm run build --workspace=@shopagent/database
npm run build:api
npm run build:worker

cp deploy/web.env.production apps/web/.env.production
npm run build --prefix apps/web
npm run build --prefix apps/admin

echo "Production build complete."
