/**
 * Thin typed wrapper over Node's built-in SQLite (node:sqlite). No native build step is needed on Windows.
 * Repositories depend on this interface only, so PostgreSQL can replace it later (ADR-001).
 */
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { applyMigrations, type SqlDb } from './sql.ts';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export type Param = SQLInputValue;

export class Db implements SqlDb {
  readonly raw: DatabaseSync;

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(resolve(path)), { recursive: true });
    this.raw = new DatabaseSync(path);
    this.raw.exec('PRAGMA foreign_keys = ON;');
    if (path !== ':memory:') this.raw.exec('PRAGMA journal_mode = WAL;');
  }

  run(sql: string, ...params: Param[]): void {
    this.raw.prepare(sql).run(...params);
  }

  get<T>(sql: string, ...params: Param[]): T | undefined {
    return this.raw.prepare(sql).get(...params) as T | undefined;
  }

  all<T>(sql: string, ...params: Param[]): T[] {
    return this.raw.prepare(sql).all(...params) as T[];
  }

  transaction<T>(fn: () => T): T {
    this.raw.exec('BEGIN IMMEDIATE');
    try {
      const out = fn();
      this.raw.exec('COMMIT');
      return out;
    } catch (e) {
      this.raw.exec('ROLLBACK');
      throw e;
    }
  }

  exec(sql: string): void {
    this.raw.exec(sql);
  }

  close(): void {
    this.raw.close();
  }
}

/** Locate database/migrations from source (tsx) or from the bundled dist. */
export function migrationsDir(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(here, 'migrations'),
    resolve(here, '../../../../database/migrations'),
    resolve(here, '../../../database/migrations'),
    resolve(process.cwd(), 'database/migrations'),
  ];
  for (const c of candidates) {
    try {
      readdirSync(c);
      return c;
    } catch {
      /* try next */
    }
  }
  throw new Error('database/migrations directory not found');
}

export function migrate(db: Db, dir = migrationsDir()): string[] {
  const migrations = readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .map((name) => ({ name, sql: readFileSync(join(dir, name), 'utf8') }));
  return applyMigrations(db, migrations);
}

/** Silence only Node's ExperimentalWarning for node:sqlite; every other warning is still printed. */
export function quietSqliteWarning(): void {
  const listeners = process.listeners('warning');
  process.removeAllListeners('warning');
  process.on('warning', (w) => {
    if (w.name === 'ExperimentalWarning' && /SQLite/i.test(w.message)) return;
    for (const l of listeners) l(w);
  });
}
