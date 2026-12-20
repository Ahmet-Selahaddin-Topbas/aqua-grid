/** Data export: complete, read only, and its audit chain re-verifies with nothing but the stated hash rule. */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { client, demoApp, DEMO } from './helpers.ts';

describe('Data export', () => {
  it('carries every decision card and observation, writes nothing, and its chain re-verifies independently', async () => {
    const ctx = await demoApp({ withHistory: true });
    const api = client(ctx.app);
    const before = (await api.get('/api/audit/verify')).body;
    const r = await api.get(`/api/farms/${DEMO.farmId}/export`);
    expect(r.status).toBe(200);
    const b = r.body;
    expect(b.format).toBe('aqua-grid-export/1');
    expect(b.notice).toContain('SYNTHETIC DEMO SCORING METHOD — NOT SCIENTIFICALLY VALIDATED — NOT APPROVED FOR PRODUCTION');

    const library = (await api.get(`/api/decisions?farmId=${DEMO.farmId}`)).body as { id: string }[];
    expect(b.decisions.map((d: { card: { decision: { id: string } } }) => d.card.decision.id).sort()).toEqual(library.map((d) => d.id).sort());
    expect(b.observations.length).toBeGreaterThan(0);

    // Building the export appended nothing to the audit trail.
    expect((await api.get('/api/audit/verify')).body.count).toBe(before.count);
    expect(b.audit.verification).toEqual({ ok: true, brokenAtSeq: null, count: before.count });
    expect(b.audit.events).toHaveLength(before.count);

    // Re-verify with node:crypto and the published rule only (no AQUA-GRID code).
    const verify = (events: typeof b.audit.events) => {
      let prev = 'GENESIS';
      for (const e of events) {
        const body = JSON.stringify({ at: e.at, actorId: e.actorId, entity: e.entity, entityId: e.entityId, event: e.event, payload: e.payload });
        const h = createHash('sha256').update(prev + body).digest('hex');
        if (e.prevHash !== prev || e.hash !== h) return e.seq as number;
        prev = e.hash;
      }
      return null;
    };
    expect(verify(b.audit.events)).toBeNull();
    const tampered = structuredClone(b.audit.events);
    tampered[3].payload = { ...tampered[3].payload, edited: true };
    expect(verify(tampered)).toBe(tampered[3].seq);
  });

  it('404s for an unknown farm', async () => {
    const ctx = await demoApp({});
    expect((await client(ctx.app).get('/api/farms/NOPE/export')).status).toBe(404);
  });
});
