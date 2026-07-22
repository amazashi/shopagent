#!/usr/bin/env node
/**
 * Apply SQL migrations & seed via mysql2 (TASK-002)
 * Usage: node scripts/db-apply.mjs [migrate|seed|reset|all]
 */
import { createConnection } from 'mysql2/promise';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { config as loadEnv } from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const envFile = process.env.SHOPAGENT_ENV_FILE?.trim()
  ? path.resolve(process.cwd(), process.env.SHOPAGENT_ENV_FILE)
  : path.resolve(root, 'apps/api/.env');

if (!existsSync(envFile)) {
  throw new Error(`Missing runtime configuration: ${envFile}`);
}
loadEnv({ path: envFile, override: false });

const config = {
  host: process.env.MYSQL_HOST ?? '127.0.0.1',
  port: Number(process.env.MYSQL_PORT ?? '3306'),
  user: process.env.MYSQL_USER ?? 'shopagent',
  password: process.env.MYSQL_PASSWORD ?? 'shopagent',
  database: process.env.MYSQL_DATABASE ?? 'shopagent',
  multipleStatements: true,
};

async function runSqlFile(conn, relativePath) {
  const fullPath = path.join(root, relativePath);
  const sql = await readFile(fullPath, 'utf8');
  console.log(`Applying ${relativePath}...`);
  await conn.query(sql);
  console.log(`Done: ${relativePath}`);
}

async function tableExists(conn, table) {
  const [rows] = await conn.query(
    'SELECT COUNT(*) AS cnt FROM information_schema.tables WHERE table_schema = ? AND table_name = ?',
    [config.database, table],
  );
  return rows[0].cnt > 0;
}

async function migrate(conn) {
  const has002 = await tableExists(conn, 'schema_migrations');
  if (has002) {
    const [rows] = await conn.query(
      "SELECT version FROM schema_migrations WHERE version = '002_full' LIMIT 1",
    );
    if (rows.length > 0) {
      console.log('002_full already applied, skipping base migration.');
    } else {
      await runSqlFile(conn, 'sql_design/migrations/002_full.sql');
    }
  } else {
    await runSqlFile(conn, 'sql_design/migrations/002_full.sql');
  }

  const [providerResourceRows] = await conn.query(
    "SELECT version FROM schema_migrations WHERE version = '003_provider_resources' LIMIT 1",
  );
  if (providerResourceRows.length === 0) {
    await runSqlFile(conn, 'sql_design/migrations/003_provider_resources.sql');
  } else {
    console.log('003_provider_resources already applied, skipping migration.');
  }

  const [galleryRows] = await conn.query(
    "SELECT version FROM schema_migrations WHERE version = '004_image_gallery' LIMIT 1",
  );
  if (galleryRows.length === 0) {
    await runSqlFile(conn, 'sql_design/migrations/004_image_gallery.sql');
  } else {
    console.log('004_image_gallery already applied, skipping migration.');
  }

  const [featureModelPointRows] = await conn.query(
    "SELECT version FROM schema_migrations WHERE version = '005_feature_model_points' LIMIT 1",
  );
  if (featureModelPointRows.length === 0) {
    await runSqlFile(conn, 'sql_design/migrations/005_feature_model_points.sql');
  } else {
    console.log('005_feature_model_points already applied, skipping migration.');
  }

  const [exploreUploadRows] = await conn.query(
    "SELECT version FROM schema_migrations WHERE version = '006_explore_uploads' LIMIT 1",
  );
  if (exploreUploadRows.length === 0) {
    await runSqlFile(conn, 'sql_design/migrations/006_explore_uploads.sql');
  } else {
    console.log('006_explore_uploads already applied, skipping migration.');
  }
}

async function seed(conn) {
  await runSqlFile(conn, 'sql_design/seed/002_full_seed.sql');
  await runSqlFile(conn, 'sql_design/seed/003_provider_models.sql');
  await runSqlFile(conn, 'sql_design/seed/005_viral_copy_model_map.sql');
  await runSqlFile(conn, 'sql_design/seed/006_image_feature_model_map.sql');
  await runSqlFile(conn, 'sql_design/seed/007_soundview_models.sql');
  await runSqlFile(conn, 'sql_design/seed/008_hifly_digital_human.sql');
  await runSqlFile(conn, 'sql_design/seed/009_hifly_training_video_edit.sql');
  await runSqlFile(conn, 'sql_design/seed/010_image_video_frame_support.sql');
  await runSqlFile(conn, 'sql_design/seed/011_reference_video_media_limits.sql');
  await runSqlFile(conn, 'sql_design/seed/012_image_fusion_limits.sql');
}

async function reset(conn) {
  console.warn('Resetting database (drop + recreate)...');
  await conn.query(`DROP DATABASE IF EXISTS \`${config.database}\``);
  await conn.query(
    `CREATE DATABASE \`${config.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  );
  await conn.changeUser({ database: config.database });
  await runSqlFile(conn, 'sql_design/migrations/001_mvp.sql');
  await runSqlFile(conn, 'sql_design/migrations/002_full.sql');
  await runSqlFile(conn, 'sql_design/migrations/003_provider_resources.sql');
  await runSqlFile(conn, 'sql_design/migrations/004_image_gallery.sql');
  await runSqlFile(conn, 'sql_design/migrations/005_feature_model_points.sql');
  await runSqlFile(conn, 'sql_design/migrations/006_explore_uploads.sql');
  await seed(conn);
}

async function main() {
  const action = process.argv[2] ?? 'all';
  const conn = await createConnection(config);
  try {
    switch (action) {
      case 'migrate':
        await migrate(conn);
        break;
      case 'seed':
        await seed(conn);
        break;
      case 'reset':
        await reset(conn);
        break;
      case 'all':
        await migrate(conn);
        await seed(conn);
        break;
      default:
        throw new Error(`Unknown action: ${action}`);
    }
    console.log('\nDatabase action completed:', action);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
