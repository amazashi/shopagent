# @shopagent/database

Prisma client aligned with `sql_design/migrations/`.

## Setup

```bash
# From repo root (MySQL via infra:up)
npm run db:setup      # migrate 002 + seed
npm run db:generate   # prisma generate
```

## Scripts

| Command | Description |
|---------|-------------|
| `npm run db:migrate` | Apply `002_full.sql` if not yet applied |
| `npm run db:seed` | Run `002_full_seed.sql` |
| `npm run db:reset` | Drop DB, run 001+002+seed (dev only) |

Fresh Docker MySQL auto-runs `001` → `002` → seed on first start.
