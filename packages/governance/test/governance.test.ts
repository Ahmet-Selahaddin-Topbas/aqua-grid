import { describe, expect, it } from 'vitest';
import type { Attestation, RoleAssignment, RuleChange, RuleChangePayload } from '@aqua-grid/domain';
import {
  approvalDisplay,
  assertCanDataStewardApprove,
  assertCanGovernanceApprove,
  assertCanValidate,
  assertRuleSetAllowedForFarm,
  classifyChange,
  evaluateChange,
  GovernanceError,
  requiredApprovals,
} from '../src/index.ts';

const at = new Date('2026-12-01T12:00:00Z');
const assign = (userId: string, role: RoleAssignment['role'], changeClasses: RoleAssignment['changeClasses'] = []): RoleAssignment => ({
  id: `${userId}-${role}`,
  userId,
  role,
  farmId: 'F',
  changeClasses,
  designatedBy: 'owner',
  validFrom: '2026-01-01T00:00:00Z',
  validTo: null,
  independenceStatement: null,
  qualificationReference: role === 'QUALIFIED_SPECIALIST' ? 'QUAL-1' : null,
});

const assignments: RoleAssignment[] = [
  assign('steward', 'DATA_STEWARD'),
  assign('specialist', 'QUALIFIED_SPECIALIST'),
  assign('approver', 'INDEPENDENT_AUTHORISED_APPROVER', ['FEASIBILITY', 'RECOMMENDATION']),
  assign('manager', 'MANAGER'),
  // a qualified independent specialist who also holds the approver role
  assign('both', 'QUALIFIED_SPECIALIST'),
  assign('both', 'INDEPENDENT_AUTHORISED_APPROVER', ['FEASIBILITY']),
];

function change(over: Partial<RuleChange>): RuleChange {
  return {
    id: 'RC1',
    farmId: 'F',
    targetRuleSetLine: 'PROD',
    targetLabel: 'PRODUCTION',
    changeType: 'FEASIBILITY_AFFECTING',
    changeClass: 'FEASIBILITY',
    payload: { kind: 'SET_CAPACITY', value: 1, unit: 't', dataStatus: 'DERIVED', citation: 'c', evidenceCode: null },
    rationale: 'r',
    evidenceReferences: [],
    requestedBy: 'steward',
    requestedAt: at.toISOString(),
    ...over,
  };
}

const att = (kind: Attestation['kind'], actorId: string, verdict: Attestation['verdict'] = 'APPROVED', t = '2026-12-01T13:00:00Z'): Attestation => ({
  id: `${kind}-${actorId}-${t}`,
  ruleChangeId: 'RC1',
  kind,
  actorId,
  at: t,
  verdict,
  reference: 'ref',
  evidenceReference: null,
  qualificationReference: null,
});

const code = (fn: () => void) => {
  try {
    fn();
    return 'OK';
  } catch (e) {
    return (e as GovernanceError).code;
  }
};

describe('Conditional approval matrix (Memo v0.4 §11.2)', () => {
  it('matches the binding matrix', () => {
    expect(requiredApprovals('FEASIBILITY_AFFECTING')).toEqual({ SCIENTIFIC_VALIDATION: true, GOVERNANCE_APPROVAL: true, DATA_STEWARD_APPROVAL: false });
    expect(requiredApprovals('PREFERENCE_METHODOLOGY')).toEqual({ SCIENTIFIC_VALIDATION: true, GOVERNANCE_APPROVAL: true, DATA_STEWARD_APPROVAL: false });
    expect(requiredApprovals('PREFERENCE_WEIGHTS')).toEqual({ SCIENTIFIC_VALIDATION: false, GOVERNANCE_APPROVAL: true, DATA_STEWARD_APPROVAL: false });
    expect(requiredApprovals('PREFERENCE_INPUT_ACCEPTANCE')).toEqual({ SCIENTIFIC_VALIDATION: false, GOVERNANCE_APPROVAL: false, DATA_STEWARD_APPROVAL: true });
    expect(requiredApprovals('TEST_DEMO_CONFIG')).toEqual({ SCIENTIFIC_VALIDATION: false, GOVERNANCE_APPROVAL: false, DATA_STEWARD_APPROVAL: false });
  });
  it('classifies changes by payload and target label', () => {
    expect(classifyChange({ kind: 'SET_WEIGHTS', weights: { PRODUCTION: 1 } }, 'PRODUCTION')).toBe('PREFERENCE_WEIGHTS');
    expect(classifyChange({ kind: 'SET_INPUT_ACCEPTANCE', decisionType: 'FEEDING', variableCode: 'BIOMASS', feeds: 'PREFERENCE', acceptedStatuses: ['ESTIMATED'], methodReference: 'm' }, 'PRODUCTION')).toBe('PREFERENCE_INPUT_ACCEPTANCE');
    expect(classifyChange({ kind: 'SET_INPUT_ACCEPTANCE', decisionType: 'FEEDING', variableCode: 'DO', feeds: 'CONSTRAINT', acceptedStatuses: ['PROXY'], methodReference: 'm' }, 'PRODUCTION')).toBe('FEASIBILITY_AFFECTING');
    expect(classifyChange({ kind: 'SET_WEIGHTS', weights: { PRODUCTION: 1 } }, 'TEST')).toBe('TEST_DEMO_CONFIG');
    expect(classifyChange({ kind: 'SET_INPUT_ACCEPTANCE', decisionType: 'FEEDING', variableCode: 'DO', feeds: 'CONSTRAINT', acceptedStatuses: ['PROXY'], methodReference: 'm' }, 'DEMO')).toBe('TEST_DEMO_CONFIG');
  });
  it('TR-16 Data Steward approval is separate from the DEMO/TEST waiver of PRODUCTION approvals', () => {
    const p = { kind: 'SET_INPUT_ACCEPTANCE', decisionType: 'FEEDING', variableCode: 'BIOMASS', feeds: 'PREFERENCE', acceptedStatuses: ['ESTIMATED'], methodReference: 'm' } as RuleChangePayload;
    for (const label of ['DEMO', 'TEST', 'PRODUCTION'] as const) {
      expect(classifyChange(p, label)).toBe('PREFERENCE_INPUT_ACCEPTANCE');
    }
    expect(requiredApprovals('PREFERENCE_INPUT_ACCEPTANCE')).toEqual({ SCIENTIFIC_VALIDATION: false, GOVERNANCE_APPROVAL: false, DATA_STEWARD_APPROVAL: true });
  });
});

describe('Independence rules (TR-15b, TR-15c)', () => {
  it('requester cannot validate own change', () => {
    expect(code(() => assertCanValidate(change({ requestedBy: 'specialist' }), 'specialist', assignments, at))).toBe('REQUESTER_CANNOT_VALIDATE');
  });
  it('requester cannot approve own change', () => {
    expect(code(() => assertCanGovernanceApprove(change({ requestedBy: 'approver' }), 'approver', assignments, at))).toBe('REQUESTER_CANNOT_APPROVE');
  });
  it('unassigned person cannot approve; a Manager role alone is not enough', () => {
    expect(code(() => assertCanGovernanceApprove(change({}), 'manager', assignments, at))).toBe('NO_VALID_APPROVER_ASSIGNMENT');
  });
  it('approver assignment must cover the change class', () => {
    const weights = change({ changeType: 'PREFERENCE_WEIGHTS', changeClass: 'RECOMMENDATION' });
    expect(code(() => assertCanGovernanceApprove(weights, 'both', assignments, at))).toBe('NO_VALID_APPROVER_ASSIGNMENT');
    expect(code(() => assertCanGovernanceApprove(weights, 'approver', assignments, at))).toBe('OK');
  });
  it('Manager cannot replace specialist validation', () => {
    expect(code(() => assertCanValidate(change({}), 'manager', assignments, at))).toBe('NOT_QUALIFIED_SPECIALIST');
  });
  it('a qualified independent specialist may give both attestations, as two records', () => {
    const c = change({});
    expect(code(() => assertCanValidate(c, 'both', assignments, at))).toBe('OK');
    expect(code(() => assertCanGovernanceApprove(c, 'both', assignments, at))).toBe('OK');
    const ev = evaluateChange(c, [att('SCIENTIFIC_VALIDATION', 'both'), att('GOVERNANCE_APPROVAL', 'both')], false);
    expect(ev.canActivate).toBe(true);
  });
  it('weights need governance approval but no scientific validation', () => {
    const w = change({ changeType: 'PREFERENCE_WEIGHTS', changeClass: 'RECOMMENDATION' });
    expect(code(() => assertCanValidate(w, 'specialist', assignments, at))).toBe('NOT_REQUIRED');
    expect(evaluateChange(w, [], false).missing).toEqual(['GOVERNANCE_APPROVAL']);
    expect(evaluateChange(w, [att('GOVERNANCE_APPROVAL', 'approver')], false).canActivate).toBe(true);
  });
  it('preference-only ESTIMATED/PROXY acceptance: Data Steward approval, no independence check', () => {
    const p = change({ changeType: 'PREFERENCE_INPUT_ACCEPTANCE', changeClass: 'NONE', requestedBy: 'steward' });
    expect(code(() => assertCanDataStewardApprove(p, 'steward', assignments, at))).toBe('OK'); // same person allowed (TR-16)
    expect(code(() => assertCanDataStewardApprove(p, 'manager', assignments, at))).toBe('NOT_DATA_STEWARD');
    expect(code(() => assertCanGovernanceApprove(p, 'approver', assignments, at))).toBe('NOT_REQUIRED');
    expect(evaluateChange(p, [att('DATA_STEWARD_APPROVAL', 'steward')], false).canActivate).toBe(true);
  });
});

describe('Activation and display (TR-15a)', () => {
  it('missing approval keeps the change inactive', () => {
    const ev = evaluateChange(change({}), [att('SCIENTIFIC_VALIDATION', 'specialist')], false);
    expect(ev.status).toBe('VALIDATED');
    expect(ev.canActivate).toBe(false);
    expect(ev.missing).toEqual(['GOVERNANCE_APPROVAL']);
  });
  it('refused approval → REFUSED and cannot activate', () => {
    const ev = evaluateChange(change({}), [att('SCIENTIFIC_VALIDATION', 'specialist'), att('GOVERNANCE_APPROVAL', 'approver', 'REFUSED')], false);
    expect(ev.status).toBe('REFUSED');
    expect(ev.canActivate).toBe(false);
  });
  it('display distinguishes required-completed, required-missing, required-refused and not-required', () => {
    const d = approvalDisplay(change({}), [att('SCIENTIFIC_VALIDATION', 'specialist', 'REFUSED')]);
    expect(d.map((x) => [x.kind, x.status])).toEqual([
      ['SCIENTIFIC_VALIDATION', 'REQUIRED_REFUSED'],
      ['GOVERNANCE_APPROVAL', 'REQUIRED_MISSING'],
      ['DATA_STEWARD_APPROVAL', 'NOT_REQUIRED'],
    ]);
    const w = approvalDisplay(change({ changeType: 'PREFERENCE_WEIGHTS', changeClass: 'RECOMMENDATION' }), [att('GOVERNANCE_APPROVAL', 'approver')]);
    expect(w.find((x) => x.kind === 'SCIENTIFIC_VALIDATION')!.status).toBe('NOT_REQUIRED');
    expect(w.find((x) => x.kind === 'GOVERNANCE_APPROVAL')!.status).toBe('REQUIRED_COMPLETED');
  });
  it('TEST/DEMO rule sets are never usable on a real farm', () => {
    expect(code(() => assertRuleSetAllowedForFarm('TEST', false))).toBe('TEST_DEMO_ON_REAL_FARM');
    expect(code(() => assertRuleSetAllowedForFarm('DEMO', true))).toBe('OK');
  });
});
