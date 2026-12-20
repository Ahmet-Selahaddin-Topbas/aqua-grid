/**
 * The storage contract every repository depends on. Two implementations exist:
 * - Node: `Db` over the built-in node:sqlite (apps/api/src/db/database.ts), used by the REST API.
 * - Browser: an adapter over sql.js (apps/web/src/standalone/browser-db.ts), used by the standalone panel.
 * Both run the same SQL migrations, triggers and repositories, so behaviour is identical.
 */
export type Param = string | number | bigint | null | Uint8Array;

export interface SqlDb {
  run(sql: string, ...params: Param[]): void;
  get<T>(sql: string, ...params: Param[]): T | undefined;
  all<T>(sql: string, ...params: Param[]): T[];
  transaction<T>(fn: () => T): T;
  exec(sql: string): void;
  close(): void;
}

export interface Migration {
  name: string;
  sql: string;
}

/** Apply migrations in name order, each once, each in its own transaction. Returns the names applied. */
export function applyMigrations(db: SqlDb, migrations: Migration[]): string[] {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migration (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL);');
  const applied = new Set(db.all<{ name: string }>('SELECT name FROM schema_migration').map((r) => r.name));
  const done: string[] = [];
  for (const m of [...migrations].sort((a, b) => a.name.localeCompare(b.name))) {
    if (applied.has(m.name)) continue;
    db.transaction(() => {
      db.exec(m.sql);
      db.run('INSERT INTO schema_migration (name, applied_at) VALUES (?, ?)', m.name, new Date().toISOString());
    });
    done.push(m.name);
  }
  return done;
}
