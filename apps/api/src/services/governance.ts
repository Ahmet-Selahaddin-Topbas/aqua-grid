/**
 * Governance service: rule-change requests, attestations (TR-15, TR-15a–c, TR-16, TR-19), activation into a
 * new append-only rule-set version, role assignments, and the governance history shown on the Decision Card.
 */
import { z } from 'zod';
import type {
  AttestationCreateSchema,
  RoleAssignmentCreateSchema,
  RuleChangeCreateSchema,
} from '@aqua-grid/domain';
import type { ApprovalKind, CriticalItemPolicy, DecisionTypeCode, RuleChange, RuleSet, RuleSetConfig } from '@aqua-grid/domain';
import {
  approvalDisplay,
  assertCanDataStewardApprove,
  assertCanGovernanceApprove,
  assertCanRequestChange,
  assertCanValidate,
  changeClassOf,
  classifyChange,
  evaluateChange,
  GovernanceError,
  hasRole,
  requiredApprovals,
} from '@aqua-grid/governance';
import { PREFERENCE_METHODS } from '@aqua-grid/modules';
import { DECISION_TYPES, resolveProfile } from '@aqua-grid/domain';
import type { Repo } from '../db/repo.ts';
import { conflict, HttpError, notFound } from './errors.ts';

type Body<T extends z.ZodType> = z.infer<T>;

export function changeView(repo: Repo, change: RuleChange) {
  const attestations = repo.attestations(change.id);
  const produced = repo.ruleSetProducedBy(change.id);
  const ev = evaluateChange(change, attestations, Boolean(produced));
  return {
    ...change,
    status: ev.status,
    canActivate: ev.canActivate,
    missing: ev.missing,
    refused: ev.refused,
    approvals: approvalDisplay(change, attestations),
    attestations,
    activatedAs: produced ? { ruleSetId: produced.id, line: produced.line, version: produced.version, at: produced.createdAt } : null,
  };
}

/**
 * Provenance shown on the Decision Card (TR-15a, TR-19): every version of the line up to the one used,
 * with the change that produced it and its approval display. No "self-activated" flag exists.
 */
export function governanceHistoryForRuleSet(repo: Repo, ruleSet: RuleSet) {
  return repo
    .ruleSets(ruleSet.farmId)
    .filter((rs) => rs.line === ruleSet.line && rs.version <= ruleSet.version)
    .sort((a, b) => a.version - b.version)
    .map((rs) => {
      const change = rs.producedByChangeId ? repo.ruleChange(rs.producedByChangeId) : undefined;
      return {
        ruleSetId: rs.id,
        version: rs.version,
        label: rs.label,
        createdAt: rs.createdAt,
        note: rs.note,
        change: change
          ? {
              id: change.id,
              changeType: change.changeType,
              changeClass: change.changeClass,
              summary: summarisePayload(change),
              requestedBy: change.requestedBy,
              requestedAt: change.requestedAt,
              approvals: approvalDisplay(change, repo.attestations(change.id)),
            }
          : null,
      };
    });
}

export function summarisePayload(c: RuleChange): string {
  const p = c.payload;
  switch (p.kind) {
    case 'ADD_THRESHOLD':
      return `Threshold ${p.threshold.checkId} (${p.threshold.label}): AMBER at ${p.threshold.amberAt}, RED at ${p.threshold.redAt} ${p.threshold.unit}${p.threshold.synthetic ? ' — SYNTHETIC' : ''}`;
    case 'SET_WEIGHTS':
      return `Weights ${Object.entries(p.weights).map(([m, w]) => `${m}=${w}`).join(', ')}`;
    case 'APPROVE_METHOD':
      return `Approve ${p.module} method ${p.methodId}`;
    case 'SET_INPUT_ACCEPTANCE':
      return `${p.decisionType}: accept ${p.variableCode} as ${p.acceptedStatuses.join('/')} feeding ${p.feeds}`;
    case 'SET_CAPACITY':
      return `Carrying capacity ${p.value} ${p.unit} (${p.dataStatus})`;
    case 'SET_HEADROOM_RULE':
      return `Headroom rule: AMBER below ${p.rule.amberBelowRatio}, RED below ${p.rule.redBelowRatio}${p.rule.synthetic ? ' — SYNTHETIC' : ''}`;
  }
}

export class GovernanceService {
  constructor(private readonly repo: Repo) {}

  list(farmId: string) {
    return this.repo.ruleChanges(farmId).map((c) => changeView(this.repo, c));
  }

  get(id: string) {
    const c = this.repo.ruleChange(id);
    if (!c) throw notFound('Rule change');
    return changeView(this.repo, c);
  }

  request(body: Body<typeof RuleChangeCreateSchema>, actorId: string) {
    const farm = this.repo.farm(body.farmId);
    if (!farm) throw notFound('Farm');
    assertCanRequestChange(this.repo.roleAssignments(farm.id), actorId, farm.id, this.repo.clock());
    const target = this.repo.latestRuleSet(farm.id, body.targetRuleSetLine);
    if (!target) throw notFound(`Rule set line ${body.targetRuleSetLine}`);
    const p = body.payload;
    const production = target.label === 'PRODUCTION';

    // Content guards that hold regardless of approvals.
    if (production) {
      if (p.kind === 'ADD_THRESHOLD' && p.threshold.synthetic) throw conflict('SYNTHETIC_IN_PRODUCTION', 'A synthetic threshold can never enter a PRODUCTION rule set.');
      if (p.kind === 'SET_HEADROOM_RULE' && p.rule.synthetic) throw conflict('SYNTHETIC_IN_PRODUCTION', 'A synthetic headroom rule can never enter a PRODUCTION rule set.');
      if (p.kind === 'APPROVE_METHOD' && PREFERENCE_METHODS[p.methodId]?.synthetic) {
        throw conflict('SYNTHETIC_IN_PRODUCTION', `${p.methodId} is a synthetic demo method and cannot be approved for PRODUCTION.`);
      }
      if (p.kind === 'SET_CAPACITY' && farm.isSynthetic) throw conflict('PRODUCTION_ON_SYNTHETIC_FARM', 'Synthetic farms use TEST/DEMO lines only.');
    }
    if (p.kind === 'SET_WEIGHTS') {
      const vals = Object.values(p.weights).filter((w): w is number => typeof w === 'number');
      if (vals.length < 2) throw new HttpError(400, 'WEIGHTS_NEED_TWO_MODULES', 'Weights are only meaningful for two preference modules (R11/R12).');
      const equal = vals.every((v) => v === vals[0]);
      if (equal && target.label !== 'TEST') {
        throw conflict('FIFTY_FIFTY_TEST_ONLY', 'An equal (50/50) weighting is permitted only in TEST-labelled rule sets. It is not a scientific method.');
      }
    }
    if (p.kind === 'APPROVE_METHOD') {
      const m = PREFERENCE_METHODS[p.methodId];
      if (!m) throw new HttpError(400, 'UNKNOWN_METHOD', `No registered method ${p.methodId}.`);
      if (m.module !== p.module) throw new HttpError(400, 'METHOD_MODULE_MISMATCH', `${p.methodId} belongs to ${m.module}.`);
    }

    const changeType = classifyChange(p, target.label);
    const change = this.repo.insertRuleChange({
      farmId: farm.id,
      targetRuleSetLine: target.line,
      targetLabel: target.label,
      changeType,
      changeClass: changeClassOf(changeType),
      payload: p,
      rationale: body.rationale,
      evidenceReferences: body.evidenceReferences,
      requestedBy: actorId,
    });
    return changeView(this.repo, change);
  }

  attest(id: string, kind: ApprovalKind, body: Body<typeof AttestationCreateSchema>, actorId: string) {
    const change = this.repo.ruleChange(id);
    if (!change) throw notFound('Rule change');
    if (this.repo.ruleSetProducedBy(change.id)) throw conflict('ALREADY_ACTIVE', 'This change is already active; history cannot be re-attested.');
    const assignments = this.repo.roleAssignments(change.farmId);
    const now = this.repo.clock();
    let roleAssignmentId: string | null = null;
    if (kind === 'SCIENTIFIC_VALIDATION') {
      assertCanValidate(change, actorId, assignments, now);
      if (!body.qualificationReference) {
        const ra = assignments.find((a) => a.userId === actorId && a.role === 'QUALIFIED_SPECIALIST');
        body = { ...body, qualificationReference: ra?.qualificationReference ?? null };
      }
    } else if (kind === 'GOVERNANCE_APPROVAL') {
      assertCanGovernanceApprove(change, actorId, assignments, now);
      roleAssignmentId =
        assignments.find((a) => a.userId === actorId && a.role === 'INDEPENDENT_AUTHORISED_APPROVER' && a.changeClasses.includes(change.changeClass))?.id ?? null;
    } else {
      assertCanDataStewardApprove(change, actorId, assignments, now);
    }
    this.repo.insertAttestation(
      { ruleChangeId: id, kind, actorId, verdict: body.verdict, reference: body.reference, evidenceReference: body.evidenceReference, qualificationReference: body.qualificationReference },
      roleAssignmentId,
    );
    return changeView(this.repo, change);
  }

  /** Activation creates a new rule-set version; it never edits an existing one. */
  activate(id: string, actorId: string) {
    const change = this.repo.ruleChange(id);
    if (!change) throw notFound('Rule change');
    const assignments = this.repo.roleAssignments(change.farmId);
    const now = this.repo.clock();
    if (!hasRole(assignments, actorId, change.farmId, 'MANAGER', now) && !hasRole(assignments, actorId, change.farmId, 'DATA_STEWARD', now)) {
      throw new GovernanceError('CANNOT_ACTIVATE', 'Only a Manager or Data Steward can publish an approved change.');
    }
    const ev = evaluateChange(change, this.repo.attestations(id), Boolean(this.repo.ruleSetProducedBy(id)));
    if (!ev.canActivate) {
      throw conflict('NOT_ACTIVATABLE', `Change is ${ev.status}. Missing: ${ev.missing.join(', ') || 'none'}; refused: ${ev.refused.join(', ') || 'none'}.`, ev);
    }
    const base = this.repo.latestRuleSet(change.farmId, change.targetRuleSetLine);
    if (!base) throw notFound('Rule set line');
    const farm = this.repo.farm(change.farmId)!;
    const config: RuleSetConfig = structuredClone(base.config);
    const p = change.payload;
    const pending: { decisionType: DecisionTypeCode; policy: CriticalItemPolicy }[] = [];

    let created: RuleSet | undefined;
    this.repo.db.transaction(() => {
      switch (p.kind) {
        case 'ADD_THRESHOLD':
          config.thresholds = [...config.thresholds.filter((t) => t.checkId !== p.threshold.checkId), p.threshold];
          break;
        case 'SET_WEIGHTS':
          config.weights = p.weights;
          break;
        case 'APPROVE_METHOD':
          config.approvedMethods = [...config.approvedMethods.filter((m) => m.module !== p.module), { module: p.module, methodId: p.methodId, ruleChangeId: change.id }];
          break;
        case 'SET_HEADROOM_RULE':
          config.headroomRule = p.rule;
          break;
        case 'SET_CAPACITY': {
          const ref = this.repo.insertReferenceValue(
            {
              farmId: farm.id, kind: 'CARRYING_CAPACITY', value: p.value, unit: p.unit, dataStatus: p.dataStatus,
              // Verified only through the approval path: SV + independent GA under PRODUCTION; TEST/DEMO values are labelled synthetic.
              verified: true, citation: p.citation, evidenceCode: p.evidenceCode, status: 'ACTIVE', isSynthetic: farm.isSynthetic,
            },
            change.id,
            actorId,
          );
          config.capacityReferenceId = ref.id;
          break;
        }
        case 'SET_INPUT_ACCEPTANCE': {
          const existing = this.repo.criticalItems(p.decisionType, base).find((c) => c.variableCode === p.variableCode);
          pending.push({
            decisionType: p.decisionType,
            policy: {
              variableCode: p.variableCode,
              feeds: p.feeds,
              acceptedStatuses: p.acceptedStatuses,
              methodReference: p.methodReference,
              approvalReference: change.id,
              maxAgeHours: existing?.maxAgeHours ?? null,
            },
          });
          break;
        }
      }
      created = this.repo.insertRuleSet(
        {
          farmId: change.farmId,
          line: base.line,
          version: base.version + 1,
          label: base.label,
          config,
          producedByChangeId: change.id,
          note: summarisePayload(change),
        },
        actorId,
      );
      for (const np of pending) this.repo.insertCriticalItem(np.decisionType, np.policy, created.id);
      this.repo.audit(actorId, 'rule_change', change.id, 'RULE_CHANGE_ACTIVATED', {
        ruleSetId: created.id,
        version: created.version,
        provenance: {
          requested_by: change.requestedBy,
          scientifically_validated_by: this.repo.attestations(change.id).find((a) => a.kind === 'SCIENTIFIC_VALIDATION' && a.verdict === 'APPROVED')?.actorId ?? null,
          governance_approved_by: this.repo.attestations(change.id).find((a) => a.kind === 'GOVERNANCE_APPROVAL' && a.verdict === 'APPROVED')?.actorId ?? null,
          data_steward_approved_by: this.repo.attestations(change.id).find((a) => a.kind === 'DATA_STEWARD_APPROVAL' && a.verdict === 'APPROVED')?.actorId ?? null,
          required: requiredApprovals(change.changeType),
        },
      });
    });
    return { change: changeView(this.repo, change), ruleSet: created! };
  }

  assignRole(body: Body<typeof RoleAssignmentCreateSchema>, actorId: string) {
    const farm = this.repo.farm(body.farmId);
    if (!farm) throw notFound('Farm');
    if (!this.repo.user(body.userId)) throw notFound('User');
    if (!hasRole(this.repo.roleAssignments(farm.id), actorId, farm.id, 'MANAGER', this.repo.clock())) {
      throw new GovernanceError('NOT_MANAGER', 'Only a Manager can assign roles.');
    }
    if (body.role === 'INDEPENDENT_AUTHORISED_APPROVER') {
      if (body.changeClasses.length === 0) throw new HttpError(400, 'CHANGE_CLASSES_REQUIRED', 'An independent approver must be authorised for at least one change class.');
      if (!body.independenceStatement) throw new HttpError(400, 'INDEPENDENCE_STATEMENT_REQUIRED', 'Record the independence statement (TR-15).');
    }
    if (body.role === 'QUALIFIED_SPECIALIST' && !body.qualificationReference) {
      throw new HttpError(400, 'QUALIFICATION_REQUIRED', 'Record the qualification reference for a Qualified Specialist (TR-15).');
    }
    return this.repo.insertRoleAssignment(
      {
        userId: body.userId, role: body.role, farmId: body.farmId, changeClasses: body.changeClasses, designatedBy: actorId,
        validFrom: this.repo.now(), validTo: body.validTo, independenceStatement: body.independenceStatement, qualificationReference: body.qualificationReference,
      },
      actorId,
    );
  }

  /** Deployment readiness for PRODUCTION use (prompt §2; TR-15 deployment requirement). Never inferred from UI. */
  productionReadiness(farmId: string) {
    const farm = this.repo.farm(farmId);
    if (!farm) throw notFound('Farm');
    const now = this.repo.clock();
    const assignments = this.repo.roleAssignments(farmId).filter((a) => !a.validTo || Date.parse(a.validTo) > now.getTime());
    const roles = new Set(assignments.map((a) => a.role));
    const prod = this.repo.ruleSets(farmId).filter((r) => r.label === 'PRODUCTION');
    // Computed from governance records: a PRODUCTION line version where some decision type resolves ACTIVE and every
    // method it would rank with is approved through governance (no synthetic method, no synthetic cut-off).
    const activeTypes: string[] = [];
    for (const line of new Set(prod.map((r) => r.line))) {
      const rs = this.repo.latestRuleSet(farmId, line)!;
      for (const code of DECISION_TYPES) {
        const p = resolveProfile(this.repo.profileFor(code, rs));
        const methodsOk = rs.config.approvedMethods.length > 0 && rs.config.approvedMethods.every((m) => m.ruleChangeId && !PREFERENCE_METHODS[m.methodId]?.synthetic);
        const cutOffsOk = rs.config.thresholds.every((t) => !t.synthetic);
        if (p.maturity === 'ACTIVE' && methodsOk && cutOffsOk) activeTypes.push(`${code} (${line} v${rs.version})`);
      }
    }
    const items = [
      { item: 'Farm is a real (non-synthetic) farm', met: !farm.isSynthetic, note: farm.isSynthetic ? 'This is the SYNTHETIC DEMO farm.' : undefined },
      { item: 'A PRODUCTION rule-set line exists', met: prod.length > 0, note: prod.length ? undefined : 'Only TEST/DEMO lines exist.' },
      { item: 'Operator assigned', met: roles.has('OPERATOR') },
      { item: 'Manager assigned', met: roles.has('MANAGER') },
      { item: 'Data Steward assigned', met: roles.has('DATA_STEWARD') },
      { item: 'Qualified Specialist assigned (with qualification reference)', met: assignments.some((a) => a.role === 'QUALIFIED_SPECIALIST' && a.qualificationReference) },
      {
        item: 'Independent Authorised Approver assigned for FEASIBILITY and RECOMMENDATION changes',
        met: ['FEASIBILITY', 'RECOMMENDATION'].every((cls) => assignments.some((a) => a.role === 'INDEPENDENT_AUTHORISED_APPROVER' && a.changeClasses.includes(cls as 'FEASIBILITY'))),
      },
      {
        item: 'A decision type is ACTIVE on a PRODUCTION line with governance-approved, non-synthetic methods and cut-offs',
        met: activeTypes.length > 0,
        note: activeTypes.length ? `Active: ${activeTypes.join(', ')}` : 'No validated Production, N/P or microplastic method exists yet (O-5, O-6, O-7).',
      },
    ];
    const met = items.filter((i) => i.met).length;
    return { farmId, ready: met === items.length, met, total: items.length, items, notReadyBecause: items.filter((i) => !i.met).map((i) => i.note ?? i.item) };
  }
}
