/**
 * Governance rules (Governance Memo v0.4: TR-15, TR-15a…c, TR-16; Architecture v0.3.3 §6).
 * Pure functions. One person may hold several roles; separation rules apply per change and per role exercised.
 */
import type {
  ApprovalDisplay,
  ApprovalKind,
  Attestation,
  ChangeClass,
  ChangeType,
  Role,
  RoleAssignment,
  RuleChange,
  RuleChangePayload,
  RuleChangeStatus,
  RuleSetLabel,
} from '@aqua-grid/domain';

export type RequiredApprovals = Record<ApprovalKind, boolean>;

/** The binding conditional approval matrix. */
export const APPROVAL_MATRIX: Record<ChangeType, RequiredApprovals> = {
  FEASIBILITY_AFFECTING: { SCIENTIFIC_VALIDATION: true, GOVERNANCE_APPROVAL: true, DATA_STEWARD_APPROVAL: false },
  PREFERENCE_METHODOLOGY: { SCIENTIFIC_VALIDATION: true, GOVERNANCE_APPROVAL: true, DATA_STEWARD_APPROVAL: false },
  PREFERENCE_WEIGHTS: { SCIENTIFIC_VALIDATION: false, GOVERNANCE_APPROVAL: true, DATA_STEWARD_APPROVAL: false },
  PREFERENCE_INPUT_ACCEPTANCE: { SCIENTIFIC_VALIDATION: false, GOVERNANCE_APPROVAL: false, DATA_STEWARD_APPROVAL: true },
  TEST_DEMO_CONFIG: { SCIENTIFIC_VALIDATION: false, GOVERNANCE_APPROVAL: false, DATA_STEWARD_APPROVAL: false },
};

export function requiredApprovals(changeType: ChangeType): RequiredApprovals {
  return APPROVAL_MATRIX[changeType];
}

export function changeClassOf(changeType: ChangeType): ChangeClass {
  switch (changeType) {
    case 'FEASIBILITY_AFFECTING':
      return 'FEASIBILITY';
    case 'PREFERENCE_METHODOLOGY':
    case 'PREFERENCE_WEIGHTS':
      return 'RECOMMENDATION';
    default:
      return 'NONE';
  }
}

/** Derive the change type from what the change does and which rule-set line it targets. */
export function classifyChange(payload: RuleChangePayload, targetLabel: RuleSetLabel): ChangeType {
  // TR-16 is independent of the rule-set label: accepting ESTIMATED/PROXY for a non-constraint input always needs
  // Data Steward approval, also on TEST/DEMO lines. A TEST/DEMO line only waives the PRODUCTION approvals (SV + GA).
  if (payload.kind === 'SET_INPUT_ACCEPTANCE' && payload.feeds !== 'CONSTRAINT') return 'PREFERENCE_INPUT_ACCEPTANCE';
  if (targetLabel !== 'PRODUCTION') return 'TEST_DEMO_CONFIG';
  switch (payload.kind) {
    case 'ADD_THRESHOLD':
    case 'SET_CAPACITY':
    case 'SET_HEADROOM_RULE':
      return 'FEASIBILITY_AFFECTING';
    case 'APPROVE_METHOD':
      return 'PREFERENCE_METHODOLOGY';
    case 'SET_WEIGHTS':
      return 'PREFERENCE_WEIGHTS';
    case 'SET_INPUT_ACCEPTANCE':
      return payload.feeds === 'CONSTRAINT' ? 'FEASIBILITY_AFFECTING' : 'PREFERENCE_INPUT_ACCEPTANCE';
  }
}

export class GovernanceError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = 'GovernanceError';
  }
}

export function activeAssignments(assignments: RoleAssignment[], userId: string, farmId: string, at: Date): RoleAssignment[] {
  const t = at.getTime();
  return assignments.filter(
    (a) =>
      a.userId === userId &&
      a.farmId === farmId &&
      Date.parse(a.validFrom) <= t &&
      (a.validTo === null || Date.parse(a.validTo) >= t),
  );
}

export function hasRole(assignments: RoleAssignment[], userId: string, farmId: string, role: Role, at: Date): boolean {
  return activeAssignments(assignments, userId, farmId, at).some((a) => a.role === role);
}

/** TR-15c: requester ≠ validator; validator must be a qualified specialist. */
export function assertCanValidate(change: RuleChange, userId: string, assignments: RoleAssignment[], at: Date): void {
  if (!requiredApprovals(change.changeType).SCIENTIFIC_VALIDATION) {
    throw new GovernanceError('NOT_REQUIRED', `Scientific validation is not required for ${change.changeType}.`);
  }
  if (userId === change.requestedBy) {
    throw new GovernanceError('REQUESTER_CANNOT_VALIDATE', 'The requester cannot scientifically validate their own change (TR-15c).');
  }
  if (!hasRole(assignments, userId, change.farmId, 'QUALIFIED_SPECIALIST', at)) {
    throw new GovernanceError('NOT_QUALIFIED_SPECIALIST', 'Only a qualified specialist can record a scientific validation (TR-15).');
  }
}

/** TR-15b: requester ≠ approver; approver needs a valid INDEPENDENT_AUTHORISED_APPROVER assignment for farm + change class. */
export function assertCanGovernanceApprove(change: RuleChange, userId: string, assignments: RoleAssignment[], at: Date): void {
  if (!requiredApprovals(change.changeType).GOVERNANCE_APPROVAL) {
    throw new GovernanceError('NOT_REQUIRED', `Governance approval is not required for ${change.changeType}.`);
  }
  if (userId === change.requestedBy) {
    throw new GovernanceError('REQUESTER_CANNOT_APPROVE', 'The requester cannot approve their own change (TR-15b).');
  }
  const ok = activeAssignments(assignments, userId, change.farmId, at).some(
    (a) => a.role === 'INDEPENDENT_AUTHORISED_APPROVER' && a.changeClasses.includes(change.changeClass),
  );
  if (!ok) {
    throw new GovernanceError(
      'NO_VALID_APPROVER_ASSIGNMENT',
      `No valid INDEPENDENT_AUTHORISED_APPROVER assignment for this farm and change class ${change.changeClass} (TR-15b). A Manager role alone is not enough.`,
    );
  }
}

/** TR-16: preference-only ESTIMATED/PROXY acceptance → Data Steward approval; no independence requirement. */
export function assertCanDataStewardApprove(change: RuleChange, userId: string, assignments: RoleAssignment[], at: Date): void {
  if (!requiredApprovals(change.changeType).DATA_STEWARD_APPROVAL) {
    throw new GovernanceError('NOT_REQUIRED', `Data Steward approval is not the approval path for ${change.changeType}.`);
  }
  if (!hasRole(assignments, userId, change.farmId, 'DATA_STEWARD', at)) {
    throw new GovernanceError('NOT_DATA_STEWARD', 'Only a Data Steward can give this approval (TR-16).');
  }
}

export interface ChangeEvaluation {
  status: RuleChangeStatus;
  canActivate: boolean;
  missing: ApprovalKind[];
  refused: ApprovalKind[];
}

/** Status from the attestations; the latest attestation of each kind counts. */
export function evaluateChange(change: RuleChange, attestations: Attestation[], activated: boolean): ChangeEvaluation {
  const req = requiredApprovals(change.changeType);
  const latest = latestByKind(attestations.filter((a) => a.ruleChangeId === change.id));
  const missing: ApprovalKind[] = [];
  const refused: ApprovalKind[] = [];
  for (const kind of Object.keys(req) as ApprovalKind[]) {
    if (!req[kind]) continue;
    const a = latest.get(kind);
    if (!a) missing.push(kind);
    else if (a.verdict === 'REFUSED') refused.push(kind);
  }
  let status: RuleChangeStatus;
  if (activated) status = 'ACTIVE';
  else if (refused.length > 0) status = 'REFUSED';
  else if (missing.length === 0) status = 'APPROVED';
  else if (req.SCIENTIFIC_VALIDATION && latest.get('SCIENTIFIC_VALIDATION')?.verdict === 'APPROVED') status = 'VALIDATED';
  else status = 'REQUESTED';
  return { status, canActivate: !activated && missing.length === 0 && refused.length === 0, missing, refused };
}

function latestByKind(attestations: Attestation[]): Map<ApprovalKind, Attestation> {
  const m = new Map<ApprovalKind, Attestation>();
  for (const a of [...attestations].sort((x, y) => Date.parse(x.at) - Date.parse(y.at))) m.set(a.kind, a);
  return m;
}

/** TR-15a display: required-completed / required-missing / required-refused / not-required — never invented. */
export function approvalDisplay(change: RuleChange, attestations: Attestation[]): ApprovalDisplay[] {
  const req = requiredApprovals(change.changeType);
  const latest = latestByKind(attestations.filter((a) => a.ruleChangeId === change.id));
  return (Object.keys(req) as ApprovalKind[]).map((kind) => {
    const a = latest.get(kind);
    if (!req[kind]) return { kind, status: 'NOT_REQUIRED', by: null, at: null, reference: null };
    if (!a) return { kind, status: 'REQUIRED_MISSING', by: null, at: null, reference: null };
    return {
      kind,
      status: a.verdict === 'APPROVED' ? 'REQUIRED_COMPLETED' : 'REQUIRED_REFUSED',
      by: a.actorId,
      at: a.at,
      reference: a.reference,
    };
  });
}

/** Roles allowed to perform an operational decision action. */
export function assertOperator(assignments: RoleAssignment[], userId: string, farmId: string, at: Date): void {
  if (!hasRole(assignments, userId, farmId, 'OPERATOR', at)) {
    throw new GovernanceError('NOT_OPERATOR', 'Only an Operator can take this decision action.');
  }
}

/** Who may request a rule change. */
export function assertCanRequestChange(assignments: RoleAssignment[], userId: string, farmId: string, at: Date): void {
  const roles = activeAssignments(assignments, userId, farmId, at).map((a) => a.role);
  if (!roles.some((r) => r === 'DATA_STEWARD' || r === 'MANAGER' || r === 'QUALIFIED_SPECIALIST')) {
    throw new GovernanceError('CANNOT_REQUEST', 'Only a Data Steward, Manager or Qualified Specialist may request a rule change.');
  }
}

/** Rule-set labels a farm may use: real farms only PRODUCTION; synthetic farms only TEST/DEMO. */
export function assertRuleSetAllowedForFarm(label: RuleSetLabel, farmIsSynthetic: boolean): void {
  if (!farmIsSynthetic && label !== 'PRODUCTION') {
    throw new GovernanceError('TEST_DEMO_ON_REAL_FARM', `A ${label} rule set can never be used on a real farm.`);
  }
  if (farmIsSynthetic && label === 'PRODUCTION') {
    throw new GovernanceError('PRODUCTION_ON_SYNTHETIC_FARM', 'A synthetic farm cannot use a PRODUCTION rule set.');
  }
}
