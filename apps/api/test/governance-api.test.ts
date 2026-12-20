/**
 * Governance through the API (TR-15, TR-15a–c, TR-16, TR-19) on a real (non-synthetic) farm fixture with a
 * PRODUCTION line. The fixture threshold below is TEST FIXTURE data used only to exercise the approval path.
 */
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import type { Repo } from '../src/db/repo.ts';
import { client } from './helpers.ts';

const FARM = 'FARM-REAL-FIXTURE';
const U = { req: 'U-REQ', spec: 'U-SPEC', spec2: 'U-SPEC2', mgr: 'U-MGR', iaa: 'U-IAA', steward: 'U-DS', op: 'U-OP' };

function realFarm(repo: Repo) {
  const db = repo.db;
  db.run('INSERT INTO farm (id, name, location, is_synthetic, default_rule_set_line, created_at) VALUES (?,?,?,?,?,?)', FARM, 'Real farm fixture', null, 0, 'MAIN', repo.now());
  db.run('INSERT INTO cage (id, farm_id, name, species, production_stage, is_synthetic) VALUES (?,?,?,?,?,?)', 'CAGE-R1', FARM, 'R1', null, null, 0);
  for (const id of Object.values(U)) db.run('INSERT INTO "user" (id, name, email, is_synthetic) VALUES (?,?,?,?)', id, id, null, 0);
  const ra = (userId: string, role: Parameters<Repo['insertRoleAssignment']>[0]['role'], extra: Partial<Parameters<Repo['insertRoleAssignment']>[0]> = {}) =>
    repo.insertRoleAssignment({ userId, role, farmId: FARM, changeClasses: [], designatedBy: null, validFrom: '2020-01-01T00:00:00Z', validTo: null, independenceStatement: null, qualificationReference: null, ...extra }, null);
  ra(U.req, 'QUALIFIED_SPECIALIST', { qualificationReference: 'Q-1' }); // requester who is also a specialist
  ra(U.spec, 'QUALIFIED_SPECIALIST', { qualificationReference: 'Q-2' });
  ra(U.spec2, 'QUALIFIED_SPECIALIST', { qualificationReference: 'Q-3' });
  ra(U.mgr, 'MANAGER');
  ra(U.iaa, 'INDEPENDENT_AUTHORISED_APPROVER', { changeClasses: ['FEASIBILITY', 'RECOMMENDATION'], independenceStatement: 'fixture' });
  ra(U.iaa, 'DATA_STEWARD');
  ra(U.steward, 'DATA_STEWARD');
  ra(U.op, 'OPERATOR');
  repo.insertRuleSet(
    {
      farmId: FARM, line: 'MAIN', version: 1, label: 'PRODUCTION',
      config: { thresholds: [], approvedMethods: [], weights: null, capacityReferenceId: null, headroomRule: null, loadMethodId: null, profileOverrides: {} },
      producedByChangeId: null, note: 'Empty PRODUCTION line',
    },
    null,
  );
}

async function setup() {
  const ctx = await buildApp({ dbPath: ':memory:' });
  realFarm(ctx.repo);
  return { ...ctx, api: client(ctx.app) };
}

const fixtureThreshold = (synthetic: boolean) => ({
  kind: 'ADD_THRESHOLD',
  threshold: {
    checkId: 'FIXTURE_DO', module: 'ENVIRONMENT', label: 'Fixture DO check', subject: { kind: 'OBSERVATION', variableCode: 'DO' },
    direction: 'LOW_IS_BAD', amberAt: 2, redAt: 1, unit: 'mg/L', source: 'TEST FIXTURE — not a sourced threshold', synthetic,
  },
});

describe('Conditional approval matrix through the API', () => {
  it('feasibility-affecting: specialist ≠ requester, independent approver ≠ requester, then activation creates v2', async () => {
    const { api, repo } = await setup();
    expect((await api.post('/api/rule-changes', U.req, { farmId: FARM, targetRuleSetLine: 'MAIN', payload: fixtureThreshold(true), rationale: 'x x x' })).body.error).toBe('SYNTHETIC_IN_PRODUCTION');
    const c = await api.post('/api/rule-changes', U.req, { farmId: FARM, targetRuleSetLine: 'MAIN', payload: fixtureThreshold(false), rationale: 'Fixture to exercise approvals' });
    expect(c.status).toBe(201);
    expect(c.body.changeType).toBe('FEASIBILITY_AFFECTING');
    expect(c.body.status).toBe('REQUESTED');
    expect(c.body.approvals.map((a: { status: string }) => a.status)).toEqual(['REQUIRED_MISSING', 'REQUIRED_MISSING', 'NOT_REQUIRED']);
    const id = c.body.id;
    const att = { verdict: 'APPROVED', reference: 'REF-1' };

    expect((await api.post(`/api/rule-changes/${id}/scientific-validation`, U.req, att)).body.error).toBe('REQUESTER_CANNOT_VALIDATE');
    expect((await api.post(`/api/rule-changes/${id}/scientific-validation`, U.mgr, att)).body.error).toBe('NOT_QUALIFIED_SPECIALIST');
    const sv = await api.post(`/api/rule-changes/${id}/scientific-validation`, U.spec, att);
    expect(sv.body.status).toBe('VALIDATED');
    expect((await api.post(`/api/rule-changes/${id}/activate`, U.mgr)).body.error).toBe('NOT_ACTIVATABLE');
    const ga1 = await api.post(`/api/rule-changes/${id}/governance-approval`, U.mgr, att);
    expect(ga1.status).toBe(403);
    expect(ga1.body.error).toBe('NO_VALID_APPROVER_ASSIGNMENT');
    const ga = await api.post(`/api/rule-changes/${id}/governance-approval`, U.iaa, att);
    expect(ga.body.status).toBe('APPROVED');
    expect(ga.body.approvals.map((a: { status: string }) => a.status)).toEqual(['REQUIRED_COMPLETED', 'REQUIRED_COMPLETED', 'NOT_REQUIRED']);
    expect((await api.post(`/api/rule-changes/${id}/activate`, U.op)).status).toBe(403);
    const act = await api.post(`/api/rule-changes/${id}/activate`, U.mgr);
    expect(act.status).toBe(200);
    expect(act.body.ruleSet.version).toBe(2);
    expect(act.body.change.status).toBe('ACTIVE');
    const hist = (await api.get(`/api/rule-sets/${act.body.ruleSet.id}`)).body.history;
    expect(hist[1].change.approvals[0]).toMatchObject({ kind: 'SCIENTIFIC_VALIDATION', status: 'REQUIRED_COMPLETED', by: U.spec });
    expect(JSON.stringify(hist)).not.toContain('self_activated');
    // Activation is append-only: version 1 still exists unchanged.
    expect(repo.ruleSets(FARM).map((r) => r.version).sort()).toEqual([1, 2]);
    expect((await api.post(`/api/rule-changes/${id}/activate`, U.mgr)).body.error).toBe('NOT_ACTIVATABLE');
  });

  it('the independent approver cannot approve a change they requested (TR-15b)', async () => {
    const { api } = await setup();
    const c = await api.post('/api/rule-changes', U.iaa, { farmId: FARM, targetRuleSetLine: 'MAIN', payload: fixtureThreshold(false), rationale: 'self' });
    const r = await api.post(`/api/rule-changes/${c.body.id}/governance-approval`, U.iaa, { verdict: 'APPROVED', reference: 'R' });
    expect(r.body.error).toBe('REQUESTER_CANNOT_APPROVE');
  });

  it('weights: governance approval only; scientific validation not required; 50/50 refused outside TEST', async () => {
    const { api } = await setup();
    const fifty = await api.post('/api/rule-changes', U.mgr, { farmId: FARM, targetRuleSetLine: 'MAIN', payload: { kind: 'SET_WEIGHTS', weights: { PRODUCTION: 0.5, ECONOMY: 0.5 } }, rationale: 'even' });
    expect(fifty.body.error).toBe('FIFTY_FIFTY_TEST_ONLY');
    const c = await api.post('/api/rule-changes', U.mgr, { farmId: FARM, targetRuleSetLine: 'MAIN', payload: { kind: 'SET_WEIGHTS', weights: { PRODUCTION: 0.7, ECONOMY: 0.3 } }, rationale: 'reviewed elsewhere' });
    expect(c.body.changeType).toBe('PREFERENCE_WEIGHTS');
    expect(c.body.approvals.map((a: { status: string }) => a.status)).toEqual(['NOT_REQUIRED', 'REQUIRED_MISSING', 'NOT_REQUIRED']);
    expect((await api.post(`/api/rule-changes/${c.body.id}/scientific-validation`, U.spec, { verdict: 'APPROVED', reference: 'R' })).body.error).toBe('NOT_REQUIRED');
    const ga = await api.post(`/api/rule-changes/${c.body.id}/governance-approval`, U.iaa, { verdict: 'APPROVED', reference: 'R' });
    expect(ga.body.canActivate).toBe(true);
  });

  it('preference input acceptance: Data Steward approval only (TR-16)', async () => {
    const { api } = await setup();
    const c = await api.post('/api/rule-changes', U.mgr, {
      farmId: FARM, targetRuleSetLine: 'MAIN',
      payload: { kind: 'SET_INPUT_ACCEPTANCE', decisionType: 'FEEDING', variableCode: 'BIOMASS', feeds: 'PREFERENCE', acceptedStatuses: ['MEASURED', 'ESTIMATED'], methodReference: 'fixture method' },
      rationale: 'estimate',
    });
    expect(c.body.changeType).toBe('PREFERENCE_INPUT_ACCEPTANCE');
    expect((await api.post(`/api/rule-changes/${c.body.id}/governance-approval`, U.iaa, { verdict: 'APPROVED', reference: 'R' })).body.error).toBe('NOT_REQUIRED');
    expect((await api.post(`/api/rule-changes/${c.body.id}/data-steward-approval`, U.mgr, { verdict: 'APPROVED', reference: 'R' })).status).toBe(403);
    const ds = await api.post(`/api/rule-changes/${c.body.id}/data-steward-approval`, U.steward, { verdict: 'APPROVED', reference: 'R' });
    expect(ds.body.status).toBe('APPROVED');
    const act = await api.post(`/api/rule-changes/${c.body.id}/activate`, U.steward);
    expect(act.status).toBe(200);
  });

  it('a constraint-feeding acceptance is feasibility-affecting; capacity cannot be ESTIMATED', async () => {
    const { api } = await setup();
    const c = await api.post('/api/rule-changes', U.mgr, {
      farmId: FARM, targetRuleSetLine: 'MAIN',
      payload: { kind: 'SET_INPUT_ACCEPTANCE', decisionType: 'FEEDING', variableCode: 'DO', feeds: 'CONSTRAINT', acceptedStatuses: ['MEASURED', 'PROXY'], methodReference: 'fixture' },
      rationale: 'proxy',
    });
    expect(c.body.changeType).toBe('FEASIBILITY_AFFECTING');
    const cap = await api.post('/api/rule-changes', U.mgr, {
      farmId: FARM, targetRuleSetLine: 'MAIN', payload: { kind: 'SET_CAPACITY', value: 10, unit: 't N', dataStatus: 'ESTIMATED', citation: 'x x x' }, rationale: 'capacity',
    });
    expect(cap.status).toBe(400);
  });

  it('a refused attestation blocks activation and is displayed as refused', async () => {
    const { api } = await setup();
    const c = await api.post('/api/rule-changes', U.req, { farmId: FARM, targetRuleSetLine: 'MAIN', payload: fixtureThreshold(false), rationale: 'x x x' });
    const r = await api.post(`/api/rule-changes/${c.body.id}/scientific-validation`, U.spec2, { verdict: 'REFUSED', reference: 'Not sourced' });
    expect(r.body.status).toBe('REFUSED');
    expect(r.body.approvals[0].status).toBe('REQUIRED_REFUSED');
    expect((await api.post(`/api/rule-changes/${c.body.id}/activate`, U.mgr)).status).toBe(409);
  });
});

describe('PRODUCTION safety', () => {
  it('a real farm keeps FEEDING DESIGNED and is not production-ready', async () => {
    const { api } = await setup();
    const r = await api.post('/api/decisions', U.op, { farmId: FARM, cageId: 'CAGE-R1', decisionType: 'FEEDING', options: [{ label: 'a', parameters: {} }] });
    expect(r.body.error).toBe('DECISION_TYPE_DESIGNED');
    const ready = (await api.get(`/api/farms/${FARM}/readiness`)).body;
    expect(ready.ready).toBe(false);
  });

  it('a TEST or DEMO rule set can never run on a real farm', async () => {
    const { api, repo } = await setup();
    repo.insertRuleSet(
      { farmId: FARM, line: 'SANDBOX', version: 1, label: 'DEMO', config: { thresholds: [], approvedMethods: [], weights: null, capacityReferenceId: null, headroomRule: null, loadMethodId: null, profileOverrides: {} }, producedByChangeId: null, note: 'misconfigured' },
      null,
    );
    const r = await api.post('/api/decisions', U.op, { farmId: FARM, cageId: 'CAGE-R1', decisionType: 'FEEDING', ruleSetLine: 'SANDBOX', options: [{ label: 'a', parameters: {} }] });
    expect(r.body.error).toBe('TEST_DEMO_ON_REAL_FARM');
  });

  it('role assignment rules: manager only; approver needs classes and an independence statement', async () => {
    const { api } = await setup();
    expect((await api.post('/api/role-assignments', U.op, { userId: U.op, role: 'MANAGER', farmId: FARM })).status).toBe(403);
    expect((await api.post('/api/role-assignments', U.mgr, { userId: U.op, role: 'INDEPENDENT_AUTHORISED_APPROVER', farmId: FARM, changeClasses: ['FEASIBILITY'] })).body.error).toBe('INDEPENDENCE_STATEMENT_REQUIRED');
    expect((await api.post('/api/role-assignments', U.mgr, { userId: U.op, role: 'QUALIFIED_SPECIALIST', farmId: FARM })).body.error).toBe('QUALIFICATION_REQUIRED');
    const ok = await api.post('/api/role-assignments', U.mgr, { userId: U.op, role: 'REVIEWER', farmId: FARM });
    expect(ok.status).toBe(201);
  });
});
