#!/usr/bin/env node

import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import mysql from 'mysql2/promise';

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

function identifier(value) {
  return `\`${String(value).replaceAll('`', '``')}\``;
}

function connectionOptions(prefix, withDatabase = true) {
  return {
    host: required(`${prefix}_HOST`),
    port: Number(required(`${prefix}_PORT`)),
    user: required(`${prefix}_USER`),
    password: required(`${prefix}_PASSWORD`),
    database: withDatabase ? required(`${prefix}_DATABASE`) : undefined,
    charset: 'utf8mb4',
    supportBigNumbers: true,
    bigNumberStrings: true,
    dateStrings: true,
    connectTimeout: 20_000,
  };
}

function normalize(value) {
  if (Buffer.isBuffer(value)) return { bufferHex: value.toString('hex') };
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, normalize(item)]),
    );
  }
  return value;
}

function rowsHash(rows) {
  const rowHashes = rows
    .map((row) =>
      createHash('sha256').update(JSON.stringify(normalize(row))).digest('hex'),
    )
    .sort();
  return createHash('sha256').update(rowHashes.join('\n')).digest('hex');
}

async function tableRows(connection, tableName) {
  const [rows] = await connection.query(`SELECT * FROM ${identifier(tableName)}`);
  return rows;
}

async function main() {
  const sourceDatabase = required('SOURCE_DATABASE');
  const targetDatabase = required('TARGET_DATABASE');
  const reportPath = resolve(
    process.env.MIGRATION_REPORT_PATH ||
      `test/outputs/db-migration/mysql-copy-${Date.now()}.json`,
  );

  const source = await mysql.createConnection(connectionOptions('SOURCE'));
  const targetServer = await mysql.createConnection(connectionOptions('TARGET', false));
  let target;
  const report = {
    startedAt: new Date().toISOString(),
    source: `${process.env.SOURCE_HOST}:${process.env.SOURCE_PORT}/${sourceDatabase}`,
    target: `${process.env.TARGET_HOST}:${process.env.TARGET_PORT}/${targetDatabase}`,
    tables: [],
  };

  try {
    const [[sourceVersion]] = await source.query('SELECT VERSION() AS version');
    const [[targetVersion]] = await targetServer.query('SELECT VERSION() AS version');
    report.sourceVersion = sourceVersion.version;
    report.targetVersion = targetVersion.version;

    const [existingTables] = await targetServer.query(
      'SELECT table_name FROM information_schema.tables WHERE table_schema = ?',
      [targetDatabase],
    );
    if (existingTables.length > 0 && process.env.ALLOW_NONEMPTY_TARGET !== 'true') {
      throw new Error(
        `Target database ${targetDatabase} is not empty (${existingTables.length} tables)`,
      );
    }

    await targetServer.query(
      `CREATE DATABASE IF NOT EXISTS ${identifier(targetDatabase)} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
    target = await mysql.createConnection(connectionOptions('TARGET'));
    await target.query('SET FOREIGN_KEY_CHECKS = 0');
    await target.query('SET UNIQUE_CHECKS = 0');

    const [tableRowsResult] = await source.query(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = ? AND table_type = 'BASE TABLE'
       ORDER BY table_name`,
      [sourceDatabase],
    );
    const tableNames = tableRowsResult.map((row) => row.table_name);

    for (const tableName of tableNames) {
      const [createRows] = await source.query(`SHOW CREATE TABLE ${identifier(tableName)}`);
      const createSql = createRows[0]['Create Table'];
      await target.query(`DROP TABLE IF EXISTS ${identifier(tableName)}`);
      await target.query(createSql);
    }

    await target.beginTransaction();
    try {
      for (const tableName of tableNames) {
        const [columnRows] = await source.query(
          `SELECT column_name, data_type, extra
           FROM information_schema.columns
           WHERE table_schema = ? AND table_name = ?
           ORDER BY ordinal_position`,
          [sourceDatabase, tableName],
        );
        const writableColumns = columnRows.filter(
          (column) => !String(column.extra || '').toUpperCase().includes('GENERATED'),
        );
        const columns = writableColumns.map((column) => column.column_name);
        const columnTypes = new Map(
          writableColumns.map((column) => [column.column_name, column.data_type]),
        );
        const rows = await tableRows(source, tableName);
        const batchSize = 200;
        for (let offset = 0; offset < rows.length; offset += batchSize) {
          const batch = rows.slice(offset, offset + batchSize);
          const values = batch.map((row) =>
            columns.map((column) => {
              const value = row[column];
              if (columnTypes.get(column) === 'json' && value != null) {
                return typeof value === 'string' ? value : JSON.stringify(value);
              }
              return value;
            }),
          );
          if (values.length > 0) {
            await target.query(
              `INSERT INTO ${identifier(tableName)} (${columns.map(identifier).join(', ')}) VALUES ?`,
              [values],
            );
          }
        }
        report.tables.push({ tableName, copiedRows: rows.length });
      }
      await target.commit();
    } catch (error) {
      await target.rollback();
      throw error;
    }

    await target.query('SET UNIQUE_CHECKS = 1');
    await target.query('SET FOREIGN_KEY_CHECKS = 1');

    for (const table of report.tables) {
      const sourceRows = await tableRows(source, table.tableName);
      const targetRows = await tableRows(target, table.tableName);
      table.sourceRows = sourceRows.length;
      table.targetRows = targetRows.length;
      table.sourceHash = rowsHash(sourceRows);
      table.targetHash = rowsHash(targetRows);
      table.verified =
        table.sourceRows === table.targetRows && table.sourceHash === table.targetHash;
      if (!table.verified) {
        throw new Error(`Verification failed for table ${table.tableName}`);
      }
    }

    report.totalRows = report.tables.reduce((sum, table) => sum + table.copiedRows, 0);
    report.verifiedTables = report.tables.filter((table) => table.verified).length;
    report.completedAt = new Date().toISOString();
    report.status = 'succeeded';
  } catch (error) {
    report.completedAt = new Date().toISOString();
    report.status = 'failed';
    report.error = error instanceof Error ? error.message : String(error);
    throw error;
  } finally {
    await mkdir(dirname(reportPath), { recursive: true });
    await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    await target?.end();
    await targetServer.end();
    await source.end();
    console.log(`Migration report: ${reportPath}`);
    console.log(
      JSON.stringify({
        status: report.status,
        tables: report.verifiedTables ?? 0,
        rows: report.totalRows ?? 0,
      }),
    );
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
