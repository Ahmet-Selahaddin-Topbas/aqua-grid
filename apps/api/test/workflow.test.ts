/**
 * Integration / E2E tests for the decision cycle through the REST API on an in-memory database
 * seeded with the SYNTHETIC DEMO farm.
 */
import { describe, expect, it } from 'vitest';
import { client, demoApp, DEMO, THREE_OPTIONS } from './helpers.ts';

const U = DEMO.users;
const C = DEMO.cages;

async function setup() {
  const ctx = await demoApp();
  return { ...ctx, api: client(ctx.app) };
}

type Opt = { label: string; parameters: Record<string, number> };
const start = (api: ReturnType<typeof client>, cageId: string, options: Opt[] = THREE_OPTIONS, extra: Record<string, unknown> = {}) =>
  api.post('/api/decisions', U.operator, { farmId: DEMO.farmId, cageId, decisionType: 'FEEDING', options, ...extra });

describe('E2E: RECOMMEND → APPROVE → EXECUTE → OUTCOME → LEARNING (synthetic DEMO)', () => {
  it('runs the full cycle with acknowledgements and closes the decision', async () => {
    const { api, repo } = await setup();
    const res = await start(api, C.A);
    expect(res.status).toBe(201);
    const card = res.body;
    expect(card.decision.id).toMatch(/^AG-DEMO-\d{4}-0001$/);
    expect(card.decision.labels).toContain('SYNTHETIC');
    expect(card.decision.labels).toContain('DEMO RULE SET');
    expect(card.outcome).toBe('RECOMMEND');
    expect(card.status).toBe('RECOMMENDED');
    expect(card.recommendation.label).toBe('Ration 2 (medium)');
    const [a, b, c] = card.options;
    expect(a.verdict.feasible).toBe(false); // RED is never rescued
    expect(a.verdict.blockingChecks[0].label).toContain('Ration size');
    expect(b.verdict.cautions).toHaveLength(1); // AMBER
    expect(c.verdict.cautions).toHaveLength(0); // GREEN
    expect(card.engine.rankingNote).toContain('single preference module; no weights');
    expect(card.acknowledgements.uncertaintyRequired).toBe(true); // ESTIMATED biomass accepted (TR-16)
    expect(card.stateHistory.map((s: { status: string }) => s.status)).toEqual(['DRAFT', 'VALIDATED', 'EVALUATED', 'RECOMMENDED']);
    expect(card.governanceHistory.length).toBeGreaterThanOrEqual(2);
    expect(card.explanation.generator).toBe('TEMPLATE');
    expect(card.expectedEffects.available).toBe(false);
    expect(card.economicComparison).toHaveLength(3);
    expect(card.economicComparison.every((e: { usedForRanking: boolean }) => !e.usedForRanking)).toBe(true); // RAW_FEED_COST not approved on DEMO
    expect(card.inputs.every((i: { ageHours: number }) => typeof i.ageHours === 'number')).toBe(true);

    const id = card.decision.id;
    let r = await api.post(`/api/decisions/${id}/approve`, U.operator, {});
    expect(r.status).toBe(409);
    expect(r.body.error).toBe('CAUTION_ACK_REQUIRED');
    r = await api.post(`/api/decisions/${id}/approve`, U.operator, { cautionAcknowledged: true });
    expect(r.body.error).toBe('UNCERTAINTY_ACK_REQUIRED');
    r = await api.post(`/api/decisions/${id}/approve`, U.operator, { cautionAcknowledged: true, uncertaintyAcknowledged: true });
    expect(r.status).toBe(200);
    expect(r.body.card.status).toBe('APPROVED');
    expect(r.body.card.allowedActions).toEqual(['RECORD_EXECUTION']);

    r = await api.post(`/api/decisions/${id}/outcome`, U.operator, { summary: 'too early' });
    expect(r.status).toBe(409);
    r = await api.post(`/api/decisions/${id}/execution`, U.operator, { executedParameters: { ration_kg_per_day: 940 }, deviationNote: 'Ten kg less delivered' });
    expect(r.body.card.status).toBe('EXECUTED');
    r = await api.post(`/api/decisions/${id}/outcome`, U.operator, { summary: 'Delivered.', values: { feed_delivered_kg: 940 } });
    expect(r.body.card.status).toBe('OUTCOME_RECORDED');
    expect(r.body.card.evaluations[0].note).toContain('Expected effect not estimated');
    expect(r.body.card.evaluations[0].difference).toBeNull();
    r = await api.post(`/api/decisions/${id}/learning-notes`, U.operator, { text: 'Note for the next cycle.', proposesRuleChange: true });
    expect(r.body.card.status).toBe('CLOSED');
    expect(r.body.card.learningNotes[0].proposesRuleChange).toBe(true);
    // A learning note never changes rules automatically.
    expect(repo.ruleSets(DEMO.farmId).filter((s) => s.line === 'DEMO')).toHaveLength(2);
    expect(repo.verifyAuditChain().ok).toBe(true);
  });

  it('is deterministic: identical inputs give identical engine results', async () => {
    const { api } = await setup();
    const one = (await start(api, C.A)).body;
    const two = (await start(api, C.A)).body;
    const strip = (c: Record<string, any>) => c.engine.options.map((o: Record<string, unknown>) => ({ ...o, optionId: undefined })); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(strip(two)).toEqual(strip(one));
    expect(two.recommendation.label).toBe(one.recommendation.label);
  });
});

describe('HOLD, NO_FEASIBLE_OPTION and external actions (TR-18)', () => {
  it('missing critical DO → HOLD; no approve/reject; external action recorded without changing the verdict', async () => {
    const { api } = await setup();
    const card = (await start(api, C.B)).body;
    expect(card.outcome).toBe('HOLD');
    expect(card.status).toBe('HOLD');
    expect(card.engine.holdReasons.join(' ')).toContain('DO');
    expect(card.recommendation).toBeNull();
    expect(card.options.every((o: { verdict: unknown }) => o.verdict === null)).toBe(true); // R1: nothing is evaluated
    const id = card.decision.id;
    expect((await api.post(`/api/decisions/${id}/approve`, U.operator, { cautionAcknowledged: true, uncertaintyAcknowledged: true })).status).toBe(409);
    const rej = await api.post(`/api/decisions/${id}/reject`, U.operator, { reason: 'nothing to reject' });
    expect(rej.body.error).toBe('REJECT_NOT_ALLOWED');
    const x = await api.post(`/api/decisions/${id}/external-actions`, U.operator, {
      action: 'Fed a reduced ration by hand',
      reason: 'DO probe offline',
      parameters: { ration_kg_per_day: 600 },
    });
    expect(x.status).toBe(200);
    const ext = x.body.card.externalActions[0];
    expect(ext.label).toBe('Not recommended or approved by AQUA-GRID');
    expect(ext.posthoc.status).toBe('INFORMATIONAL');
    expect(ext.posthoc.feasibleUnderCurrentRules).toBe(false);
    expect(x.body.card.status).toBe('HOLD');
    expect(x.body.card.outcome).toBe('HOLD');
    const o = await api.post(`/api/decisions/${id}/outcome`, U.operator, { summary: 'Fish fed normally.', externalActionId: x.body.createdId });
    expect(o.status).toBe(200);
    expect(o.body.card.outcomes[0].externalActionId).toBe(x.body.createdId);
    expect(o.body.card.status).toBe('HOLD');
  });

  it('every option RED → NO_FEASIBLE_OPTION, nothing ranked', async () => {
    const { api } = await setup();
    const card = (await start(api, C.C)).body;
    expect(card.outcome).toBe('NO_FEASIBLE_OPTION');
    expect(card.status).toBe('EVALUATED');
    expect(card.recommendation).toBeNull();
    expect(card.options.every((o: { verdict: { rank: number | null } }) => o.verdict.rank === null)).toBe(true);
    expect(card.allowedActions).toContain('RECORD_EXTERNAL_ACTION');
  });

  it('external actions are refused after a recommendation', async () => {
    const { api } = await setup();
    const card = (await start(api, C.A)).body;
    const r = await api.post(`/api/decisions/${card.decision.id}/external-actions`, U.operator, { action: 'something', reason: 'because' });
    expect(r.body.error).toBe('EXTERNAL_ACTION_NOT_ALLOWED');
  });
});

describe('Resolving a HOLD by re-running on current data', () => {
  it('adds the missing reading, re-runs, links the records, and never edits the held decision', async () => {
    const { api } = await setup();
    const held = (await start(api, C.B)).body;
    const id = held.decision.id;
    expect(held.allowedActions).toContain('RERUN_WITH_CURRENT_DATA');
    expect((await api.post(`/api/decisions/${id}/rerun`, U.manager)).status).toBe(403);
    await api.post('/api/observations', U.operator, { farmId: DEMO.farmId, cageId: C.B, variableCode: 'DO', value: 7.0, unit: 'mg/L', observedAt: '2026-06-15T11:50:00Z', sourceId: DEMO.sources.manual, dataStatus: 'MEASURED' });
    const r = await api.post(`/api/decisions/${id}/rerun`, U.operator);
    expect(r.status).toBe(201);
    expect(r.body.outcome).toBe('RECOMMEND');
    expect(r.body.rerun.of).toBe(id);
    expect(r.body.options.map((o: { label: string }) => o.label)).toEqual(held.options.map((o: { label: string }) => o.label));
    const old = (await api.get(`/api/decisions/${id}`)).body;
    expect(old.status).toBe('HOLD');
    expect(old.outcome).toBe('HOLD');
    expect(old.rerun.by).toBe(r.body.decision.id);
    expect(old.allowedActions).not.toContain('RERUN_WITH_CURRENT_DATA');
    expect((await api.post(`/api/decisions/${id}/rerun`, U.operator)).body.error).toBe('ALREADY_RERUN');
    expect((await api.post(`/api/decisions/${r.body.decision.id}/rerun`, U.operator)).body.error).toBe('RERUN_NOT_ALLOWED');
  });
});

describe('Mockup corrections (panel directive §9)', () => {
  it('A: a synthetic scoring method is labelled as such in the ranking note and the module result', async () => {
    const { api } = await setup();
    const card = (await start(api, C.A)).body;
    const label = 'SYNTHETIC DEMO SCORING METHOD — NOT SCIENTIFICALLY VALIDATED — NOT APPROVED FOR PRODUCTION';
    expect(card.engine.rankingNote).toContain(label);
    expect(card.options[1].modules.PRODUCTION.reason).toContain(label);
    expect(card.options[1].modules.PRODUCTION.synthetic).toBe(true);
  });

  it('B: NOT_CRITICAL capacity is still applicable — GREEN · PARTIAL with the missing check named, never GREEN · COMPLETE', async () => {
    const { api } = await setup();
    const card = (await start(api, C.A)).body;
    const green = card.options[2].verdict.constraintSummaries.ENVIRONMENT;
    expect(green.state).toBe('GREEN');
    expect(green.completeness).toBe('PARTIAL');
    expect(green.display).toBe('GREEN · PARTIAL — Carrying capacity (Headroom) not assessed');
    expect(card.profile.capacityDependency).toBe('NOT_CRITICAL');
    expect(card.outcome).toBe('RECOMMEND'); // NOT_CRITICAL: missing capacity does not HOLD (R6d)
  });

  it('C: DEMO waives PRODUCTION approvals but the TR-16 Data Steward approval is still required and recorded', async () => {
    const { api } = await setup();
    const card = (await start(api, C.A)).body;
    const v2 = card.governanceHistory.find((h: { version: number }) => h.version === 2);
    expect(v2.change.changeType).toBe('PREFERENCE_INPUT_ACCEPTANCE');
    const byKind = Object.fromEntries(v2.change.approvals.map((a: { kind: string; status: string }) => [a.kind, a.status]));
    expect(byKind).toEqual({ SCIENTIFIC_VALIDATION: 'NOT_REQUIRED', GOVERNANCE_APPROVAL: 'NOT_REQUIRED', DATA_STEWARD_APPROVAL: 'REQUIRED_COMPLETED' });
    // Without the steward's approval the change cannot activate, even on a DEMO line.
    const c = await api.post('/api/rule-changes', U.manager, { farmId: DEMO.farmId, targetRuleSetLine: 'DEMO', payload: { kind: 'SET_INPUT_ACCEPTANCE', decisionType: 'FEEDING', variableCode: 'WATER_TEMP', feeds: 'CONTEXT', acceptedStatuses: ['MEASURED', 'PROXY'], methodReference: 'demo' }, rationale: 'demo' });
    expect(c.body.changeType).toBe('PREFERENCE_INPUT_ACCEPTANCE');
    expect((await api.post(`/api/rule-changes/${c.body.id}/activate`, U.manager)).body.error).toBe('NOT_ACTIVATABLE');
  });

  it('D: the lifecycle is branch-aware — taken path, current state and the next states still possible', async () => {
    const { api } = await setup();
    const rec = (await start(api, C.A)).body;
    expect(rec.lifecycle).toEqual({ taken: ['DRAFT', 'VALIDATED', 'EVALUATED', 'RECOMMENDED'], current: 'RECOMMENDED', next: ['APPROVED', 'REVISED', 'REJECTED'], terminal: false });
    const hold = (await start(api, C.B)).body;
    expect(hold.lifecycle).toMatchObject({ taken: ['DRAFT', 'HOLD'], current: 'HOLD', next: [], terminal: true });
    const unr = (await start(api, C.D, [{ label: 'X', parameters: { ration_kg_per_day: 800 } }])).body;
    expect(unr.lifecycle.next).toEqual(['CHOSEN_WITHOUT_RANKING', 'CLOSED_NO_SELECTION']);
  });
});

describe('Workspace pre-check', () => {
  it('reports missingness, accepted non-measured inputs and applicable checks without persisting anything', async () => {
    const { api, repo } = await setup();
    const before = repo.auditEvents({ limit: 100000 }).length;
    const b = (await api.get(`/api/farms/${DEMO.farmId}/precheck?decisionType=FEEDING&cageId=${C.B}`)).body;
    expect(b.holdExpected).toBe(true);
    expect(b.criticalItems.failures[0].variableCode).toBe('DO');
    const a = (await api.get(`/api/farms/${DEMO.farmId}/precheck?decisionType=FEEDING&cageId=${C.A}`)).body;
    expect(a.holdExpected).toBe(false);
    expect(a.criticalItems.acceptedNonMeasured[0]).toMatchObject({ variableCode: 'BIOMASS', dataStatus: 'ESTIMATED' });
    expect(a.environmentalChecks.map((c: { checkId: string }) => c.checkId)).toEqual(['DEMO_DO_MIN', 'DEMO_RATION_LIMIT', 'CARRYING_CAPACITY']);
    const m = (await api.get(`/api/farms/${DEMO.farmId}/precheck?decisionType=MARINE_CAPACITY_NP`)).body;
    expect(m.runnable).toBe(false);
    expect(repo.auditEvents({ limit: 100000 }).length).toBe(before);
  });
});

describe('Revision (H2/H3/H4) and rejection (TR-12)', () => {
  it('H2 to a listed feasible option; RED option refused', async () => {
    const { api } = await setup();
    const card = (await start(api, C.A)).body;
    const [red, , green] = card.options;
    const bad = await api.post(`/api/decisions/${card.decision.id}/revise`, U.operator, { reason: 'try red', optionId: red.id, cautionAcknowledged: true, uncertaintyAcknowledged: true });
    expect(bad.body.error).toBe('OPTION_NOT_FEASIBLE');
    const ok = await api.post(`/api/decisions/${card.decision.id}/revise`, U.operator, { reason: 'prefer the smaller ration', optionId: green.id, uncertaintyAcknowledged: true });
    expect(ok.status).toBe(200);
    expect(ok.body.card.status).toBe('REVISED');
    expect(ok.body.card.humanActions[0].recheck.feasible).toBe(true);
  });

  it('H3 new parameters are revalidated: RED refused, GREEN accepted', async () => {
    const { api } = await setup();
    const card = (await start(api, C.A)).body;
    const red = await api.post(`/api/decisions/${card.decision.id}/revise`, U.operator, {
      reason: 'bigger', newOption: { label: 'Operator ration', parameters: { ration_kg_per_day: 1300, demo_production_score: 99 } }, cautionAcknowledged: true, uncertaintyAcknowledged: true,
    });
    expect(red.status).toBe(409);
    expect(red.body.error).toBe('REVISION_BLOCKED');
    const ok = await api.post(`/api/decisions/${card.decision.id}/revise`, U.operator, {
      reason: 'site judgement', newOption: { label: 'Operator ration', parameters: { ration_kg_per_day: 820, demo_production_score: 70 } }, uncertaintyAcknowledged: true,
    });
    expect(ok.body.card.status).toBe('REVISED');
    expect(ok.body.card.options.find((o: { origin: string }) => o.origin === 'REVISION')).toBeTruthy();
  });

  it('REJECT needs a reason and blocks execution', async () => {
    const { api } = await setup();
    const card = (await start(api, C.A)).body;
    expect((await api.post(`/api/decisions/${card.decision.id}/reject`, U.operator, {})).status).toBe(400);
    const r = await api.post(`/api/decisions/${card.decision.id}/reject`, U.operator, { reason: 'Weather window closing' });
    expect(r.body.card.status).toBe('REJECTED');
    const e = await api.post(`/api/decisions/${card.decision.id}/execution`, U.operator, {});
    expect(e.status).toBe(409);
  });
});

describe('FEASIBLE_UNRANKED (TR-17): choose without ranking / close with no selection', () => {
  const unranked = [
    { label: 'Ration X', parameters: { ration_kg_per_day: 820 } },
    { label: 'Ration Y', parameters: { ration_kg_per_day: 760 } },
  ];
  it('CHOOSE_WITHOUT_RANKING labels the choice and allows execution', async () => {
    const { api } = await setup();
    const card = (await start(api, C.D, unranked)).body;
    expect(card.outcome).toBe('FEASIBLE_UNRANKED');
    expect(card.noRecommendationNote).toBe('The system has not ranked or recommended these options.');
    expect(card.allowedActions).toEqual(['CHOOSE_WITHOUT_RANKING', 'CLOSE_NO_SELECTION']);
    expect((await api.post(`/api/decisions/${card.decision.id}/approve`, U.operator, { cautionAcknowledged: true, uncertaintyAcknowledged: true })).status).toBe(409);
    const r = await api.post(`/api/decisions/${card.decision.id}/choose`, U.operator, { optionId: card.options[1].id, reason: 'Operator choice', uncertaintyAcknowledged: true });
    expect(r.status).toBe(200);
    expect(r.body.card.status).toBe('CHOSEN_WITHOUT_RANKING');
    expect(r.body.card.humanActions[0].label).toBe('CHOSEN WITHOUT RANKING — NOT RECOMMENDED BY AQUA-GRID.');
    const e = await api.post(`/api/decisions/${card.decision.id}/execution`, U.operator, { executedParameters: { ration_kg_per_day: 760 } });
    expect(e.body.card.status).toBe('EXECUTED');
  });

  it('CLOSE_NO_SELECTION closes with a reason', async () => {
    const { api } = await setup();
    const card = (await start(api, C.D, unranked)).body;
    const r = await api.post(`/api/decisions/${card.decision.id}/close-no-selection`, U.operator, { reason: 'Postponed to tomorrow' });
    expect(r.body.card.status).toBe('CLOSED_NO_SELECTION');
  });

  it('a TEST line with two governed preference modules ranks with its TEST weights', async () => {
    const { api } = await setup();
    const card = (await start(api, C.A, THREE_OPTIONS, { ruleSetLine: 'TEST' })).body;
    expect(card.outcome).toBe('RECOMMEND');
    expect(card.engine.weightsUsed).toEqual({ PRODUCTION: 0.5, ECONOMY: 0.5 });
    expect(card.decision.labels).toContain('TEST RULE SET');
  });
});

describe('Maturity, roles and assessment-only', () => {
  it('DESIGNED decision types cannot run (R0)', async () => {
    const { api } = await setup();
    for (const t of ['MARINE_CAPACITY_NP', 'VALUE_CREATION']) {
      const r = await api.post('/api/decisions', U.operator, { farmId: DEMO.farmId, cageId: C.A, decisionType: t, options: THREE_OPTIONS });
      expect(r.status).toBe(409);
      expect(r.body.error).toBe('DECISION_TYPE_DESIGNED');
    }
  });

  it('only an Operator takes decision actions; anonymous calls are refused', async () => {
    const { api } = await setup();
    const card = (await start(api, C.A)).body;
    const r = await api.post(`/api/decisions/${card.decision.id}/approve`, U.manager, { cautionAcknowledged: true, uncertaintyAcknowledged: true });
    expect(r.status).toBe(403);
    expect(r.body.error).toBe('NOT_OPERATOR');
    expect((await api.post('/api/decisions', undefined, {})).status).toBe(401);
    expect((await api.post('/api/decisions', U.operator, { farmId: DEMO.farmId, cageId: C.A, decisionType: 'FEEDING', options: [] })).body.error).toBe('OPTIONS_REQUIRED');
  });

  it('microplastic: assessment recorded, no recommendation, no regulatory consequence', async () => {
    const { api } = await setup();
    const det = (await api.get(`/api/farms/${DEMO.farmId}/detections`)).body as unknown as { id: string }[];
    const missing = await api.post('/api/decisions', U.operator, { farmId: DEMO.farmId, cageId: null, decisionType: 'MICROPLASTIC_QUALITY' });
    expect(missing.body.error).toBe('DETECTION_REQUIRED');
    const r = await api.post('/api/decisions', U.operator, { farmId: DEMO.farmId, cageId: null, decisionType: 'MICROPLASTIC_QUALITY', detectionId: det[0]!.id });
    expect(r.body.outcome).toBe('ASSESSMENT_RECORDED');
    expect(r.body.recommendation).toBeNull();
    const q = r.body.options[0].modules.QUALITY;
    expect(q.kind).toBe('INFORMATIONAL');
    expect(JSON.stringify(q)).toContain('NONE');
  });
});

describe('Decision Library and append-only memory', () => {
  it('filters the library and refuses UPDATE/DELETE on decision memory', async () => {
    const { api, db } = await setup();
    await start(api, C.A);
    await start(api, C.B);
    const all = (await api.get(`/api/decisions?farmId=${DEMO.farmId}`)).body as unknown as unknown[];
    expect(all).toHaveLength(2);
    const holds = (await api.get(`/api/decisions?farmId=${DEMO.farmId}&outcome=HOLD`)).body as unknown as { outcome: string }[];
    expect(holds.map((d) => d.outcome)).toEqual(['HOLD']);
    for (const sql of ["UPDATE decision SET maturity = 'X'", 'DELETE FROM decision', "UPDATE observation SET value = 0", 'DELETE FROM audit_event', "UPDATE engine_result SET outcome = 'RECOMMEND'", 'DELETE FROM rule_set']) {
      expect(() => db.run(sql)).toThrow(/append-only/);
    }
  });

  it('a tampered audit event breaks verification at that event (triggers removed to simulate direct file tampering)', async () => {
    const { api, db } = await setup();
    await start(api, C.A);
    expect((await api.get('/api/audit/verify')).body.ok).toBe(true);
    const target = db.get<{ seq: number }>("SELECT seq FROM audit_event WHERE event = 'DECISION_STARTED' LIMIT 1")!.seq;
    db.run('DROP TRIGGER audit_event_no_update');
    db.run("UPDATE audit_event SET payload_json = '{\"forged\":true}' WHERE seq = ?", target);
    const v = (await api.get('/api/audit/verify')).body;
    expect(v.ok).toBe(false);
    expect(v.brokenAtSeq).toBe(target);
    const o = (await api.get(`/api/farms/${DEMO.farmId}/overview`)).body;
    expect(o.summary.auditChain).toMatchObject({ ok: false, brokenAtSeq: target });
  });

  it('the audit chain detects tampering only through hashes (and the table refuses edits)', async () => {
    const { api, repo } = await setup();
    await start(api, C.A);
    const v = (await api.get('/api/audit/verify')).body;
    expect(v.ok).toBe(true);
    expect(v.count).toBe(repo.auditEvents({ limit: 100000 }).length);
  });
});
