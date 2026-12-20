/**
 * SqlDb over sql.js (SQLite compiled to plain JavaScript, no WebAssembly), so the standalone panel runs the
 * same migrations, append-only triggers, repositories and services as the REST server — inside the browser.
 */
import type { Database } from 'sql.js';
import type { Param, SqlDb } from '../../../api/src/db/sql.ts';

type Bindable = string | number | null | Uint8Array;
const bind = (params: Param[]): Bindable[] => params.map((p) => (typeof p === 'bigint' ? Number(p) : p));

export class BrowserDb implements SqlDb {
  constructor(readonly raw: Database) {
    this.raw.exec('PRAGMA foreign_keys = ON;');
  }

  run(sql: string, ...params: Param[]): void {
    this.raw.run(sql, bind(params));
  }

  get<T>(sql: string, ...params: Param[]): T | undefined {
    const stmt = this.raw.prepare(sql);
    try {
      stmt.bind(bind(params));
      return stmt.step() ? (stmt.getAsObject() as T) : undefined;
    } finally {
      stmt.free();
    }
  }

  all<T>(sql: string, ...params: Param[]): T[] {
    const stmt = this.raw.prepare(sql);
    try {
      stmt.bind(bind(params));
      const out: T[] = [];
      while (stmt.step()) out.push(stmt.getAsObject() as T);
      return out;
    } finally {
      stmt.free();
    }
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

  /** Serialise the whole database. sql.js reopens it to export, which resets pragmas, so foreign keys are re-enabled. */
  export(): Uint8Array {
    const bytes = this.raw.export();
    this.raw.exec('PRAGMA foreign_keys = ON;');
    return bytes;
  }

  close(): void {
    this.raw.close();
  }
}
