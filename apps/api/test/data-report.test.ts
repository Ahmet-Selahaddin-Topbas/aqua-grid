/** Data intake (manual, CSV, correction), validation view, overview and the monthly report. */
import { describe, expect, it } from 'vitest';
import { client, demoApp, DEMO, THREE_OPTIONS } from './helpers.ts';

const U = DEMO.users;

async function setup(withHistory = false) {
  const ctx = await demoApp({ withHistory });
  return { ...ctx, api: client(ctx.app) };
}

describe('Observation intake', () => {
  it('records a manual observation and refuses hand-entered DERIVED values', async () => {
    const { api } = await setup();
    const base = { farmId: DEMO.farmId, cageId: DEMO.cages.B, variableCode: 'DO', value: 7.1, unit: 'mg/L', observedAt: '2026-06-15T11:00:00Z', sourceId: DEMO.sources.manual, dataStatus: 'MEASURED' };
    const ok = await api.post('/api/observations', U.operator, base);
    expect(ok.status).toBe(201);
    expect(ok.body.isSynthetic).toBe(true);
    const derived = await api.post('/api/observations', U.operator, { ...base, dataStatus: 'DERIVED' });
    expect(derived.body.error).toBe('DERIVED_BY_CALCULATION_ONLY');
    expect((await api.post('/api/observations', U.reviewer, base)).status).toBe(403);
    // With DO now present, Cage B no longer holds.
    const d = await api.post('/api/decisions', U.operator, { farmId: DEMO.farmId, cageId: DEMO.cages.B, decisionType: 'FEEDING', options: THREE_OPTIONS });
    expect(d.body.outcome).toBe('RECOMMEND');
  });

  it('CSV import validates each row and reports rejects; nothing is dropped silently', async () => {
    const { api } = await setup();
    const now = '2026-06-15T11:30:00Z';
    const csv = [
      'cage_id,variable_code,value,unit,observed_at,source_id,data_status,quality_status',
      `${DEMO.cages.A},WATER_TEMP,19.1,°C,${now},${DEMO.sources.sensor},MEASURED,VALID`,
      `${DEMO.cages.A},DO,abc,mg/L,${now},${DEMO.sources.sensor},MEASURED,VALID`,
      `${DEMO.cages.A},NOT_A_VARIABLE,1,x,${now},${DEMO.sources.sensor},MEASURED,VALID`,
      `${DEMO.cages.A},DO,6.8,mg/L,not-a-date,${DEMO.sources.sensor},MEASURED,VALID`,
    ].join('\n');
    const r = await api.post(`/api/farms/${DEMO.farmId}/observations/import`, U.steward, { csv });
    expect(r.status).toBe(200);
    expect(r.body.accepted).toBe(1);
    expect(r.body.rejected).toBe(3);
    expect(r.body.results.filter((x: { ok: boolean }) => !x.ok).map((x: { row: number }) => x.row)).toEqual([3, 4, 5]);
    expect((await api.post(`/api/farms/${DEMO.farmId}/observations/import`, U.steward, { csv: 'a,b\n1,2' })).body.error).toBe('CSV_COLUMNS');
  });

  it('a correction supersedes the old value; history is kept and validation is shown', async () => {
    const { api } = await setup();
    const view = (await api.get(`/api/farms/${DEMO.farmId}/observations?cageId=${DEMO.cages.B}`)).body;
    expect(view.supersededCount).toBeGreaterThanOrEqual(1);
    const sal = view.observations.find((o: { variableCode: string }) => o.variableCode === 'SALINITY');
    expect(sal.value).toBe(37.8);
    expect(sal.supersedesId).toBeTruthy();
    expect(sal.validation.valid).toBe(true);
    expect(sal.validation.checks ?? sal.validation.issues).toBeDefined();
  });
});

describe('Overview, decision types and report', () => {
  it('overview shows maturity per decision type under the DEMO line and the readiness gate', async () => {
    const { api } = await setup(true);
    const o = (await api.get(`/api/farms/${DEMO.farmId}/overview`)).body;
    const m = Object.fromEntries(o.decisionTypes.map((d: { code: string; maturity: string }) => [d.code, d.maturity]));
    expect(m).toEqual({ FEEDING: 'ACTIVE', MARINE_CAPACITY_NP: 'DESIGNED', VALUE_CREATION: 'DESIGNED', MICROPLASTIC_QUALITY: 'ASSESSMENT_ONLY' });
    expect(o.ruleSet.label).toBe('DEMO');
    expect(o.readiness.ready).toBe(false);
    expect(o.readiness.met).toBeLessThan(o.readiness.total);
    expect(o.readiness.notReadyBecause.join(' ')).toContain('SYNTHETIC DEMO farm');
    expect(o.summary.auditChain.ok).toBe(true);
    expect(o.environment).toBe('DEMO');
  });

  it('monthly report keeps categories separate and produces no combined score', async () => {
    const { api } = await setup(true);
    const month = '2026-06';
    const r = (await api.get(`/api/farms/${DEMO.farmId}/reports/monthly?month=${month}`)).body;
    expect(r.labels).toContain('SYNTHETIC');
    expect(r.note).toContain('no combined performance score');
    expect(r.recommendationsHandled.approved).toBe(1);
    expect(r.recommendationsHandled.executedAsRecommended).toBe(1);
    expect(r.note).toContain('not an official regulatory filing');
    expect(r.externalActions.count).toBe(1);
    expect(r.unrankedChoices.chosenWithoutRanking).toBe(0);
    expect(r.systemOutcomes.recommend + r.systemOutcomes.hold + r.systemOutcomes.feasibleUnranked).toBe(r.decisions.total);
    expect(r.production.fcr.available).toBe(true);
    expect(r.production.fcr.dataStatus).toBe('DERIVED');
    expect(r.production.fcr.note).toContain('O-14');
    expect(JSON.stringify(r)).not.toMatch(/"score"|performanceScore|overallScore/);
    expect((await api.get(`/api/farms/${DEMO.farmId}/reports/monthly?month=2026-13`)).status).toBe(400);
  });

  it('overview numbers come from persisted records, not constants', async () => {
    const { api } = await setup(true);
    const o = (await api.get(`/api/farms/${DEMO.farmId}/overview`)).body;
    // DEMO history: 0001 closed, 0002 HOLD, 0003 RECOMMENDED, 0004 FEASIBLE_UNRANKED
    expect(o.summary.awaitingAction.count).toBe(2);
    expect(o.summary.awaitingAction.breakdown).toBe('1 recommended · 1 unranked');
    expect(o.summary.onHold.count).toBe(1);
    expect(o.summary.pendingRuleChanges.count).toBe(0);
    expect(o.queue.map((x: { status: string }) => x.status).sort()).toEqual(['FEASIBLE_UNRANKED', 'HOLD', 'RECOMMENDED']);
    const hold = o.queue.find((x: { status: string }) => x.status === 'HOLD');
    expect(hold.primary).toMatchObject({ kind: 'RESOLVE_INPUT', variableCode: 'DO' });
    const b = o.cages.find((c: { id: string }) => c.id === DEMO.cages.B);
    expect(b.readings.find((r: { variableCode: string }) => r.variableCode === 'DO')).toMatchObject({ missing: true, critical: true, feeds: 'CONSTRAINT' });
    const c = o.cages.find((x: { id: string }) => x.id === DEMO.cages.C);
    expect(c.readings.find((r: { variableCode: string }) => r.variableCode === 'DO')).toMatchObject({ value: 3.6, dataStatus: 'MEASURED', threshold: { state: 'RED', synthetic: true } });
    // A new rule-change request is counted immediately.
    await api.post('/api/rule-changes', U.steward, { farmId: DEMO.farmId, targetRuleSetLine: 'TEST', payload: { kind: 'SET_INPUT_ACCEPTANCE', decisionType: 'FEEDING', variableCode: 'WATER_TEMP', feeds: 'CONTEXT', acceptedStatuses: ['MEASURED', 'ESTIMATED'], methodReference: 'demo' }, rationale: 'demo request' });
    expect((await api.get(`/api/farms/${DEMO.farmId}/overview`)).body.summary.pendingRuleChanges.count).toBe(1);
  });

  it('observation provenance shows source, correction chain and validation', async () => {
    const { api } = await setup();
    const view = (await api.get(`/api/farms/${DEMO.farmId}/observations?cageId=${DEMO.cages.B}`)).body;
    const sal = view.observations.find((o: { variableCode: string }) => o.variableCode === 'SALINITY');
    const p = (await api.get(`/api/observations/${sal.id}`)).body;
    expect(p.source.id).toBe(DEMO.sources.manual);
    expect(p.supersedes).toHaveLength(1);
    expect(p.supersedes[0].qualityStatus).toBe('SUSPECT');
    expect(p.validation.valid).toBe(true);
    expect(p.audit[0].event).toBe('OBSERVATION_CORRECTED');
  });

  it('reference values are readable but have no direct write endpoint', async () => {
    const { api } = await setup();
    expect((await api.get(`/api/farms/${DEMO.farmId}/reference-values`)).body).toEqual([]);
    expect((await api.post('/api/reference-values', U.manager, { value: 1 })).status).toBe(404);
  });

  it('meta exposes the method registry honestly: no N/P method, synthetic methods flagged', async () => {
    const { api } = await setup();
    const meta = (await api.get('/api/meta')).body;
    expect(meta.methods.npPressure).toEqual([]);
    expect(meta.methods.preference.find((m: { id: string }) => m.id === 'DEMO_SYNTHETIC_OPTION_SCORE').synthetic).toBe(true);
    const baseline = Object.fromEntries(meta.baselineProfiles.map((p: { code: string; maturity: string }) => [p.code, p.maturity]));
    expect(baseline.FEEDING).toBe('DESIGNED');
  });
});
