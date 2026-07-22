import { config as loadEnv } from 'dotenv';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * The API .env is the single runtime configuration source for API and Worker.
 * SHOPAGENT_ENV_FILE is available for CI or an explicitly isolated environment.
 */
export function resolveRuntimeEnvFile(): string {
  const override = process.env.SHOPAGENT_ENV_FILE?.trim();
  return override
    ? resolve(process.cwd(), override)
    : resolve(__dirname, '../../.env');
}

export function loadRuntimeEnv(): string {
  const file = resolveRuntimeEnvFile();
  if (!existsSync(file)) {
    throw new Error(
      `Missing runtime configuration: ${file}. Copy apps/api/.env.example to apps/api/.env.`,
    );
  }
  loadEnv({ path: file, override: false });
  return file;
}
