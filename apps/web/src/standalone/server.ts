/**
 * The standalone panel's "server": the same route table, services, engine, governance rules, migrations and
 * append-only triggers as the REST API, running in the browser on sql.js. Data stays in this browser
 * (localStorage); nothing is sent anywhere. "Reset demo data" rebuilds the SYNTHETIC DEMO farm.
 */
import initSqlJs from 'sql.js/dist/sql-asm-memory-growth.js';
import migration001 from '../../../../database/migrations/001_init.sql?raw';
import migration002 from '../../../../database/migrations/002_rerun_link.sql?raw';
import { applyMigrations } from '../../../api/src/db/sql.ts';
import { Repo, seedRegistry } from '../../../api/src/db/repo.ts';
import { buildRoutes, buildServices, dispatch, type Route, type RouteResult } from '../../../api/src/routes.ts';
import { seedDemo } from '../../../api/src/seed/demo.ts';
import { BrowserDb } from './browser-db.ts';

const KEY = 'aqua-grid.standalone.db.v1';
const MIGRATIONS = [
  { name: '001_init.sql', sql: migration001 },
  { name: '002_rerun_link.sql', sql: migration002 },
];

interface Runtime {
  db: BrowserDb;
  repo: Repo;
  routes: Route[];
}

export interface StorageState {
  persisted: boolean;
  restored: boolean;
  bytes: number;
  error: string | null;
}

export const storage: StorageState = { persisted: false, restored: false, bytes: 0, error: null };
let runtime: Promise<Runtime> | null = null;

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

function readSaved(): Uint8Array | null {
  try {
    const v = localStorage.getItem(KEY);
    return v ? fromBase64(v) : null;
  } catch {
    return null;
  }
}

function save(db: BrowserDb): void {
  try {
    const bytes = db.export();
    localStorage.setItem(KEY, toBase64(bytes));
    storage.persisted = true;
    storage.bytes = bytes.length;
    storage.error = null;
  } catch (e) {
    storage.persisted = false;
    storage.error = e instanceof Error ? e.message : String(e);
  }
}

async function boot(fresh: boolean): Promise<Runtime> {
  const SQL = await initSqlJs();
  const saved = fresh ? null : readSaved();
  let db: BrowserDb;
  if (saved) {
    try {
      db = new BrowserDb(new SQL.Database(saved));
      db.get('SELECT COUNT(*) AS n FROM farm');
      storage.restored = true;
    } catch {
      db = new BrowserDb(new SQL.Database());
      storage.restored = false;
    }
  } else {
    db = new BrowserDb(new SQL.Database());
    storage.restored = false;
  }
  applyMigrations(db, MIGRATIONS);
  const repo = new Repo(db);
  seedRegistry(repo);
  if (repo.farms().length === 0) {
    seedDemo(repo);
    save(db);
  }
  return { db, repo, routes: buildRoutes(buildServices(repo), { llmExplanationEnabled: false }) };
}

export function ready(): Promise<Runtime> {
  runtime ??= boot(false);
  return runtime;
}

/** Same request shape as fetch against the REST API; the body is JSON-cloned both ways, as over HTTP. */
export async function handle(method: 'GET' | 'POST', url: string, body: unknown, userId: string | null): Promise<RouteResult> {
  const rt = await ready();
  const res = dispatch(rt.routes, rt.repo, {
    method,
    url,
    body: body === undefined ? undefined : JSON.parse(JSON.stringify(body)),
    userHeader: userId ?? undefined,
  });
  if (method !== 'GET' && res.status < 400) save(rt.db);
  return { status: res.status, body: JSON.parse(JSON.stringify(res.body ?? null)) };
}

/** Throw away this browser's data and rebuild the SYNTHETIC DEMO farm. */
export async function resetDemo(): Promise<void> {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable: the rebuilt database lives in memory only */
  }
  if (runtime) (await runtime).db.close();
  runtime = boot(true);
  await runtime;
}

/** The browser's database as an SQLite file, for the data export. */
export async function databaseBytes(): Promise<Uint8Array> {
  return (await ready()).db.export();
}
