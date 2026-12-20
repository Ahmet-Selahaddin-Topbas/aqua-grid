/** Runtime configuration from environment variables (see .env.example). No secrets are required. */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** Minimal .env loader (no dependency). Existing environment variables win. */
export function loadDotEnv(path = resolve(process.cwd(), '.env')): void {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!m || line.trim().startsWith('#')) continue;
    const [, k, v] = m as unknown as [string, string, string];
    if (process.env[k] === undefined) process.env[k] = v.replace(/^"(.*)"$/, '$1');
  }
}

export function config() {
  loadDotEnv();
  return {
    port: Number(process.env.AQUA_GRID_API_PORT ?? 4000),
    host: process.env.AQUA_GRID_API_HOST ?? '127.0.0.1',
    dbPath: process.env.AQUA_GRID_DB_PATH ?? './data/aqua-grid.db',
    logLevel: process.env.AQUA_GRID_LOG_LEVEL ?? 'info',
  };
}
