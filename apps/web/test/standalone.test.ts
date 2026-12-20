/**
 * The standalone panel's storage path: the sql.js adapter (pure JS SQLite, as in the browser) running the same
 * migrations, triggers, seed and route table as the REST server. Run here in Node; the browser runs the same code.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import initSqlJs from 'sql.js/dist/sql-asm-memory-growth.js';
import { applyMigrations } from '../../api/src/db/sql.ts';
import { Repo, seedRegistry } from '../../api/src/db/repo.ts';
import { buildRoutes, buildServices, dispatch } from '../../api/src/routes.ts';
import { seedDemo, DEMO } from '../../api/src/seed/demo.ts';
import { BrowserDb } from '../src/standalone/browser-db.ts';

const sql = (f: string) => readFileSync(new URL(`../../../database/migrations/${f}`, import.meta.url), 'utf8');

async function runtime(bytes?: Uint8Array) {
  const SQL = await initSqlJs();
  const db = new BrowserDb(bytes ? new SQL.Database(bytes) : new SQL.Database());
  applyMigrations(db, [
    { name: '001_init.sql', sql: sql('001_init.sql') },
    { name: '002_rerun_link.sql', sql: sql('002_rerun_link.sql') },
  ]);
  const repo = new Repo(db);
  seedRegistry(repo);
  if (repo.farms().length === 0) seedDemo(repo);
  const routes = buildRoutes(buildServices(repo), { llmExplanationEnabled: false });
  const call = (method: 'GET' | 'POST', url: string, body?: unknown, user?: string) => dispatch(routes, repo, { method, url, body, userHeader: user });
  return { db, repo, call };
}

describe('Standalone runtime (sql.js, same route table)', () => {
  it('seeds the DEMO farm and serves the same overview as the REST server', async () => {
    const { call } = await runtime();
    const o = call('GET', `/api/farms/${DEMO.farmId}/overview`).body as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(o.summary.awaitingAction.count).toBe(2);
    expect(o.summary.onHold.count).toBe(1);
    expect(o.summary.auditChain.ok).toBe(true);
  });

  it('enforces the same rules: roles, acknowledgements, append-only triggers', async () => {
    const { call, db } = await runtime();
    const card = call('POST', '/api/decisions', { farmId: DEMO.farmId, cageId: DEMO.cages.A, decisionType: 'FEEDING', options: [
      { label: 'A', parameters: { ration_kg_per_day: 950, demo_production_score: 80 } },
      { label: 'B', parameters: { ration_kg_per_day: 700, demo_production_score: 55 } },
    ] }, DEMO.users.operator);
    expect(card.status).toBe(201);
    const id = (card.body as { decision: { id: string } }).decision.id;
    expect(call('POST', `/api/decisions/${id}/approve`, {}, DEMO.users.manager).status).toBe(403);
    expect((call('POST', `/api/decisions/${id}/approve`, {}, DEMO.users.operator).body as { error: string }).error).toBe('CAUTION_ACK_REQUIRED');
    expect(call('POST', `/api/decisions/${id}/approve`, { cautionAcknowledged: true, uncertaintyAcknowledged: true }, DEMO.users.operator).status).toBe(200);
    expect(call('POST', '/api/decisions', {}).status).toBe(401);
    expect(() => db.run('DELETE FROM decision')).toThrow(/append-only/);
    expect(() => db.run("UPDATE audit_event SET event = 'X'")).toThrow(/append-only/);
  });

  it('survives export/reload (the browser keeps the bytes) with foreign keys and the audit chain intact', async () => {
    const first = await runtime();
    first.call('POST', '/api/observations', { farmId: DEMO.farmId, cageId: DEMO.cages.B, variableCode: 'DO', value: 7, unit: 'mg/L', observedAt: new Date().toISOString(), sourceId: DEMO.sources.manual, dataStatus: 'MEASURED' }, DEMO.users.operator);
    const bytes = first.db.export();
    expect(first.db.get<{ foreign_keys: number }>('PRAGMA foreign_keys')?.foreign_keys).toBe(1);
    const second = await runtime(bytes);
    expect(second.repo.farms()).toHaveLength(1);
    expect((second.call('GET', '/api/audit/verify').body as { ok: boolean }).ok).toBe(true);
    const hold = (second.call('GET', `/api/decisions?farmId=${DEMO.farmId}&status=HOLD`).body as { id: string }[])[0]!;
    const rerun = second.call('POST', `/api/decisions/${hold.id}/rerun`, {}, DEMO.users.operator);
    expect((rerun.body as { outcome: string }).outcome).toBe('RECOMMEND');
  });

  it('unknown routes return 404 like the server', async () => {
    const { call } = await runtime();
    expect(call('GET', '/api/nope').status).toBe(404);
  });
});
