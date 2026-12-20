/**
 * Typed repository. Every write to decision memory, governance and observations is an INSERT
 * (the database refuses UPDATE/DELETE on those tables). Every write also appends a hash-chained audit event.
 */
import { sha256Hex, uuid } from '../util/hash.ts';
import {
  BASELINE_PROFILES,
  VARIABLES,
  applyOverride,
  type ApprovalKind,
  type Attestation,
  type CriticalItemPolicy,
  type DataSource,
  type DecisionStatus,
  type DecisionTypeCode,
  type DecisionTypeProfile,
  type Observation,
  type ReferenceValue,
  type RoleAssignment,
  type RuleChange,
  type RuleSet,
  type RuleSetConfig,
  type VariableDef,
} from '@aqua-grid/domain';
import type { Param, SqlDb as Db } from './sql.ts';

export type Clock = () => Date;

const j = (v: unknown) => JSON.stringify(v);
const p = <T>(s: string | null): T => (s === null ? (null as T) : (JSON.parse(s) as T));
const b = (n: number | bigint) => Number(n) === 1;

export interface FarmRow {
  id: string;
  name: string;
  location: string | null;
  isSynthetic: boolean;
  defaultRuleSetLine: string;
}
export interface CageRow {
  id: string;
  farmId: string;
  name: string;
  species: string | null;
  productionStage: string | null;
  isSynthetic: boolean;
}
export interface UserRow {
  id: string;
  name: string;
  email: string | null;
  isSynthetic: boolean;
}

export class Repo {
  constructor(
    readonly db: Db,
    readonly clock: Clock = () => new Date(),
  ) {}

  now(): string {
    return this.clock().toISOString();
  }

  id(prefix: string): string {
    return `${prefix}-${uuid()}`;
  }

  // ------------------------------------------------------------ audit (hash chain)

  audit(actorId: string | null, entity: string, entityId: string, event: string, payload: unknown): void {
    const prev = this.db.get<{ hash: string }>('SELECT hash FROM audit_event ORDER BY seq DESC LIMIT 1');
    const at = this.now();
    const body = j({ at, actorId, entity, entityId, event, payload });
    const prevHash = prev?.hash ?? 'GENESIS';
    const hash = sha256Hex(prevHash + body);
    this.db.run(
      'INSERT INTO audit_event (id, at, actor_id, entity, entity_id, event, payload_json, prev_hash, hash) VALUES (?,?,?,?,?,?,?,?,?)',
      this.id('AUD'), at, actorId, entity, entityId, event, j(payload), prevHash, hash,
    );
  }

  auditEvents(filter: { entity?: string; entityId?: string; limit?: number }) {
    const where: string[] = [];
    const params: Param[] = [];
    if (filter.entity) { where.push('entity = ?'); params.push(filter.entity); }
    if (filter.entityId) { where.push('entity_id = ?'); params.push(filter.entityId); }
    const rows = this.db.all<Record<string, string | number | null>>(
      `SELECT * FROM audit_event ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY seq DESC LIMIT ?`,
      ...params, filter.limit ?? 200,
    );
    return rows.map((r) => ({ seq: r.seq, id: r.id, at: r.at, actorId: r.actor_id, entity: r.entity, entityId: r.entity_id, event: r.event, payload: p(r.payload_json as string), prevHash: r.prev_hash, hash: r.hash }));
  }

  /** Every audit event, oldest first: the whole chain, as an export needs it to be re-verified elsewhere. */
  auditChain() {
    return this.db.all<Record<string, string | number | null>>('SELECT * FROM audit_event ORDER BY seq ASC').map((r) => ({
      seq: r.seq as number, id: r.id as string, at: r.at as string, actorId: r.actor_id as string | null, entity: r.entity as string,
      entityId: r.entity_id as string, event: r.event as string, payload: p(r.payload_json as string), prevHash: r.prev_hash as string, hash: r.hash as string,
    }));
  }

  verifyAuditChain(): { ok: boolean; brokenAtSeq: number | null; count: number } {
    const rows = this.db.all<{ seq: number; at: string; actor_id: string | null; entity: string; entity_id: string; event: string; payload_json: string; prev_hash: string; hash: string }>(
      'SELECT * FROM audit_event ORDER BY seq ASC',
    );
    let prev = 'GENESIS';
    for (const r of rows) {
      const body = j({ at: r.at, actorId: r.actor_id, entity: r.entity, entityId: r.entity_id, event: r.event, payload: JSON.parse(r.payload_json) });
      const h = sha256Hex(prev + body);
      if (r.prev_hash !== prev || r.hash !== h) return { ok: false, brokenAtSeq: r.seq, count: rows.length };
      prev = r.hash;
    }
    return { ok: true, brokenAtSeq: null, count: rows.length };
  }

  // ------------------------------------------------------------ context

  farms(): FarmRow[] {
    return this.db.all<Record<string, string | number | null>>('SELECT * FROM farm ORDER BY name').map((r) => ({
      id: r.id as string, name: r.name as string, location: r.location as string | null, isSynthetic: b(r.is_synthetic as number), defaultRuleSetLine: r.default_rule_set_line as string,
    }));
  }

  farm(id: string): FarmRow | undefined {
    return this.farms().find((f) => f.id === id);
  }

  cages(farmId: string): CageRow[] {
    return this.db.all<Record<string, string | number | null>>('SELECT * FROM cage WHERE farm_id = ? ORDER BY name', farmId).map((r) => ({
      id: r.id as string, farmId: r.farm_id as string, name: r.name as string, species: r.species as string | null, productionStage: r.production_stage as string | null, isSynthetic: b(r.is_synthetic as number),
    }));
  }

  users(): UserRow[] {
    return this.db.all<Record<string, string | number | null>>('SELECT * FROM "user" ORDER BY name').map((r) => ({
      id: r.id as string, name: r.name as string, email: r.email as string | null, isSynthetic: b(r.is_synthetic as number),
    }));
  }

  user(id: string): UserRow | undefined {
    return this.users().find((u) => u.id === id);
  }

  roleAssignments(farmId?: string): RoleAssignment[] {
    const rows = farmId
      ? this.db.all<Record<string, string | null>>('SELECT * FROM role_assignment WHERE farm_id = ? ORDER BY created_at', farmId)
      : this.db.all<Record<string, string | null>>('SELECT * FROM role_assignment ORDER BY created_at');
    return rows.map((r) => ({
      id: r.id as string, userId: r.user_id as string, role: r.role as RoleAssignment['role'], farmId: r.farm_id as string,
      changeClasses: p(r.change_classes_json as string), designatedBy: r.designated_by ?? null, validFrom: r.valid_from as string, validTo: r.valid_to ?? null,
      independenceStatement: r.independence_statement ?? null, qualificationReference: r.qualification_reference ?? null,
    }));
  }

  insertRoleAssignment(a: Omit<RoleAssignment, 'id'>, actorId: string | null): RoleAssignment {
    const id = this.id('RA');
    this.db.run(
      'INSERT INTO role_assignment (id, user_id, role, farm_id, change_classes_json, designated_by, valid_from, valid_to, independence_statement, qualification_reference, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      id, a.userId, a.role, a.farmId, j(a.changeClasses), a.designatedBy, a.validFrom, a.validTo, a.independenceStatement, a.qualificationReference, this.now(),
    );
    this.audit(actorId, 'role_assignment', id, 'ROLE_ASSIGNED', a);
    return { ...a, id };
  }

  // ------------------------------------------------------------ registry

  variables(): VariableDef[] {
    return this.db.all<Record<string, string | number | null>>('SELECT * FROM variable ORDER BY code').map((r) => ({
      code: r.code as string, name: r.name as string, canonicalUnit: r.canonical_unit as string, allowedUnits: p(r.allowed_units_json as string),
      physicalMin: r.physical_min as number | null, physicalMax: r.physical_max as number | null, description: r.description as string, openNote: r.open_note as string | null,
    }));
  }

  dataSources(): DataSource[] {
    return this.db.all<Record<string, string | number>>('SELECT * FROM data_source ORDER BY name').map((r) => ({
      id: r.id as string, name: r.name as string, type: r.type as DataSource['type'], qualityStatus: r.quality_status as DataSource['qualityStatus'], isSynthetic: b(r.is_synthetic as number),
    }));
  }

  baselineProfile(code: DecisionTypeCode): DecisionTypeProfile {
    const t = this.db.get<Record<string, string>>('SELECT * FROM decision_type WHERE code = ?', code);
    if (!t) return BASELINE_PROFILES[code];
    const roles = this.db.all<Record<string, string>>('SELECT * FROM module_role WHERE decision_type = ? ORDER BY module', code);
    return {
      code,
      title: t.title!,
      checklist: p(t.checklist_json!),
      moduleRoles: roles.map((r) => ({ module: r.module as never, priority: r.priority as never, effect: r.effect as never, source: r.source! })),
      capacityDependency: t.capacity_dependency as DecisionTypeProfile['capacityDependency'],
      criticalItems: [],
      applicableEnvironmentalChecks: p(t.applicable_env_checks_json!),
      declaredMaturity: t.declared_maturity as DecisionTypeProfile['declaredMaturity'],
      profileSource: 'BASELINE',
    };
  }

  /** Critical-item policies: baseline rows overridden per variable by rows of the rule-set line's latest version that defines them. */
  criticalItems(code: DecisionTypeCode, ruleSet: RuleSet): CriticalItemPolicy[] {
    const lineIds = this.db
      .all<{ id: string }>('SELECT id FROM rule_set WHERE farm_id = ? AND line = ? AND version <= ? ORDER BY version', ruleSet.farmId, ruleSet.line, ruleSet.version)
      .map((r) => r.id);
    const rows = this.db.all<Record<string, string | number | null>>(
      'SELECT * FROM critical_item_policy WHERE decision_type = ? ORDER BY created_at',
      code,
    );
    const map = new Map<string, CriticalItemPolicy>();
    const apply = (r: Record<string, string | number | null>) =>
      map.set(r.variable_code as string, {
        variableCode: r.variable_code as string,
        feeds: r.feeds as CriticalItemPolicy['feeds'],
        acceptedStatuses: p(r.accepted_statuses_json as string),
        methodReference: r.method_reference as string | null,
        approvalReference: r.approval_reference as string | null,
        maxAgeHours: r.max_age_hours as number | null,
      });
    rows.filter((r) => r.rule_set_id === null).forEach(apply);
    for (const id of lineIds) rows.filter((r) => r.rule_set_id === id).forEach(apply);
    return [...map.values()];
  }

  insertCriticalItem(code: DecisionTypeCode, policy: CriticalItemPolicy, ruleSetId: string | null): void {
    this.db.run(
      'INSERT INTO critical_item_policy (id, decision_type, variable_code, feeds, accepted_statuses_json, method_reference, approval_reference, max_age_hours, rule_set_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      this.id('CIP'), code, policy.variableCode, policy.feeds, j(policy.acceptedStatuses), policy.methodReference, policy.approvalReference, policy.maxAgeHours, ruleSetId, this.now(),
    );
  }

  profileFor(code: DecisionTypeCode, ruleSet: RuleSet): DecisionTypeProfile {
    const base = this.baselineProfile(code);
    const withOverride = applyOverride(base, ruleSet.config.profileOverrides[code], ruleSet.label);
    return { ...withOverride, criticalItems: this.criticalItems(code, ruleSet) };
  }

  // ------------------------------------------------------------ observations

  private mapObs(r: Record<string, string | number | null>): Observation & { note: string | null; recordedBy: string | null } {
    return {
      id: r.id as string, farmId: r.farm_id as string, cageId: r.cage_id as string | null, variableCode: r.variable_code as string, value: r.value as number | null,
      unit: r.unit as string, observedAt: r.observed_at as string, recordedAt: r.recorded_at as string, sourceId: r.source_id as string,
      dataStatus: r.data_status as Observation['dataStatus'], qualityStatus: r.quality_status as Observation['qualityStatus'], isSynthetic: b(r.is_synthetic as number),
      derivation: p(r.derivation_json as string | null), supersedesId: r.supersedes_id as string | null, note: r.note as string | null, recordedBy: r.recorded_by as string | null,
    };
  }

  observations(farmId: string, filter: { cageId?: string | null; variableCode?: string } = {}) {
    const where = ['farm_id = ?'];
    const params: Param[] = [farmId];
    if (filter.cageId !== undefined && filter.cageId !== null) { where.push('(cage_id = ? OR cage_id IS NULL)'); params.push(filter.cageId); }
    if (filter.variableCode) { where.push('variable_code = ?'); params.push(filter.variableCode); }
    return this.db
      .all<Record<string, string | number | null>>(`SELECT * FROM observation WHERE ${where.join(' AND ')} ORDER BY observed_at DESC, recorded_at DESC`, ...params)
      .map((r) => this.mapObs(r));
  }

  observation(id: string) {
    const r = this.db.get<Record<string, string | number | null>>('SELECT * FROM observation WHERE id = ?', id);
    return r ? this.mapObs(r) : undefined;
  }

  insertObservation(o: Omit<Observation, 'id' | 'recordedAt'> & { note?: string | null }, actorId: string | null, id?: string): Observation {
    const obs: Observation = { ...o, id: id ?? this.id('OBS'), recordedAt: this.now() };
    this.db.run(
      'INSERT INTO observation (id, farm_id, cage_id, variable_code, value, unit, note, observed_at, recorded_at, recorded_by, source_id, data_status, quality_status, is_synthetic, derivation_json, supersedes_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      obs.id, obs.farmId, obs.cageId, obs.variableCode, obs.value, obs.unit, o.note ?? null, obs.observedAt, obs.recordedAt, actorId, obs.sourceId,
      obs.dataStatus, obs.qualityStatus, obs.isSynthetic ? 1 : 0, obs.derivation ? j(obs.derivation) : null, obs.supersedesId,
    );
    this.audit(actorId, 'observation', obs.id, obs.supersedesId ? 'OBSERVATION_CORRECTED' : 'OBSERVATION_RECORDED', { variable: obs.variableCode, value: obs.value, unit: obs.unit, dataStatus: obs.dataStatus, supersedes: obs.supersedesId });
    return obs;
  }

  // ------------------------------------------------------------ reference values & rule sets

  referenceValue(id: string): ReferenceValue | undefined {
    const r = this.db.get<Record<string, string | number | null>>('SELECT * FROM reference_value WHERE id = ?', id);
    if (!r) return undefined;
    return {
      id: r.id as string, farmId: r.farm_id as string, kind: r.kind as string, value: r.value as number, unit: r.unit as string,
      dataStatus: r.data_status as ReferenceValue['dataStatus'], verified: b(r.verified as number), citation: r.citation as string | null,
      evidenceCode: r.evidence_code as string | null, status: r.status as ReferenceValue['status'], isSynthetic: b(r.is_synthetic as number),
    };
  }

  referenceValues(farmId: string): (ReferenceValue & { ruleChangeId: string | null })[] {
    return this.db.all<{ id: string; rule_change_id: string | null }>('SELECT id, rule_change_id FROM reference_value WHERE farm_id = ? ORDER BY created_at DESC', farmId).map((r) => ({
      ...this.referenceValue(r.id)!,
      ruleChangeId: r.rule_change_id,
    }));
  }

  insertReferenceValue(v: Omit<ReferenceValue, 'id'>, ruleChangeId: string | null, actorId: string | null): ReferenceValue {
    const id = this.id('REF');
    this.db.run(
      'INSERT INTO reference_value (id, farm_id, kind, value, unit, data_status, verified, citation, evidence_code, status, is_synthetic, rule_change_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
      id, v.farmId, v.kind, v.value, v.unit, v.dataStatus, v.verified ? 1 : 0, v.citation, v.evidenceCode, v.status, v.isSynthetic ? 1 : 0, ruleChangeId, this.now(),
    );
    this.audit(actorId, 'reference_value', id, 'REFERENCE_VALUE_CREATED', { ...v, ruleChangeId });
    return { ...v, id };
  }

  private mapRuleSet(r: Record<string, string | number | null>): RuleSet {
    return {
      id: r.id as string, farmId: r.farm_id as string, line: r.line as string, version: Number(r.version), label: r.label as RuleSet['label'],
      config: p<RuleSetConfig>(r.config_json as string), producedByChangeId: r.produced_by_change_id as string | null, createdAt: r.created_at as string, note: r.note as string,
    };
  }

  ruleSets(farmId: string): RuleSet[] {
    return this.db.all<Record<string, string | number | null>>('SELECT * FROM rule_set WHERE farm_id = ? ORDER BY line, version DESC', farmId).map((r) => this.mapRuleSet(r));
  }

  ruleSet(id: string): RuleSet | undefined {
    const r = this.db.get<Record<string, string | number | null>>('SELECT * FROM rule_set WHERE id = ?', id);
    return r ? this.mapRuleSet(r) : undefined;
  }

  latestRuleSet(farmId: string, line: string): RuleSet | undefined {
    const r = this.db.get<Record<string, string | number | null>>('SELECT * FROM rule_set WHERE farm_id = ? AND line = ? ORDER BY version DESC LIMIT 1', farmId, line);
    return r ? this.mapRuleSet(r) : undefined;
  }

  insertRuleSet(rs: Omit<RuleSet, 'id' | 'createdAt'>, actorId: string | null): RuleSet {
    const id = this.id('RS');
    const createdAt = this.now();
    this.db.run(
      'INSERT INTO rule_set (id, farm_id, line, version, label, config_json, produced_by_change_id, created_at, note) VALUES (?,?,?,?,?,?,?,?,?)',
      id, rs.farmId, rs.line, rs.version, rs.label, j(rs.config), rs.producedByChangeId, createdAt, rs.note,
    );
    this.audit(actorId, 'rule_set', id, 'RULE_SET_VERSION_CREATED', { line: rs.line, version: rs.version, label: rs.label, producedByChangeId: rs.producedByChangeId });
    return { ...rs, id, createdAt };
  }

  // ------------------------------------------------------------ governance

  private mapChange(r: Record<string, string | null>): RuleChange {
    return {
      id: r.id!, farmId: r.farm_id!, targetRuleSetLine: r.target_rule_set_line!, targetLabel: r.target_label as RuleChange['targetLabel'],
      changeType: r.change_type as RuleChange['changeType'], changeClass: r.change_class as RuleChange['changeClass'], payload: p(r.payload_json!),
      rationale: r.rationale!, evidenceReferences: p(r.evidence_refs_json!), requestedBy: r.requested_by!, requestedAt: r.requested_at!,
    };
  }

  ruleChanges(farmId: string): RuleChange[] {
    return this.db.all<Record<string, string | null>>('SELECT * FROM rule_change WHERE farm_id = ? ORDER BY requested_at DESC', farmId).map((r) => this.mapChange(r));
  }

  ruleChange(id: string): RuleChange | undefined {
    const r = this.db.get<Record<string, string | null>>('SELECT * FROM rule_change WHERE id = ?', id);
    return r ? this.mapChange(r) : undefined;
  }

  insertRuleChange(c: Omit<RuleChange, 'id' | 'requestedAt'>): RuleChange {
    const id = this.id('RC');
    const requestedAt = this.now();
    this.db.run(
      'INSERT INTO rule_change (id, farm_id, target_rule_set_line, target_label, change_type, change_class, payload_json, rationale, evidence_refs_json, requested_by, requested_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      id, c.farmId, c.targetRuleSetLine, c.targetLabel, c.changeType, c.changeClass, j(c.payload), c.rationale, j(c.evidenceReferences), c.requestedBy, requestedAt,
    );
    this.audit(c.requestedBy, 'rule_change', id, 'RULE_CHANGE_REQUESTED', { changeType: c.changeType, payload: c.payload });
    return { ...c, id, requestedAt };
  }

  attestations(ruleChangeId: string): Attestation[] {
    const sv = this.db.all<Record<string, string | null>>('SELECT * FROM scientific_validation WHERE rule_change_id = ?', ruleChangeId);
    const ga = this.db.all<Record<string, string | null>>('SELECT * FROM governance_approval WHERE rule_change_id = ?', ruleChangeId);
    const ds = this.db.all<Record<string, string | null>>('SELECT * FROM data_steward_approval WHERE rule_change_id = ?', ruleChangeId);
    const map = (kind: ApprovalKind) => (r: Record<string, string | null>): Attestation => ({
      id: r.id!, ruleChangeId, kind, actorId: r.actor_id!, at: r.at!, verdict: r.verdict as Attestation['verdict'], reference: r.reference!,
      evidenceReference: r.evidence_reference ?? null, qualificationReference: r.qualification_reference ?? null,
    });
    return [...sv.map(map('SCIENTIFIC_VALIDATION')), ...ga.map(map('GOVERNANCE_APPROVAL')), ...ds.map(map('DATA_STEWARD_APPROVAL'))];
  }

  insertAttestation(a: Omit<Attestation, 'id' | 'at'>, roleAssignmentId: string | null): Attestation {
    const id = this.id(a.kind === 'SCIENTIFIC_VALIDATION' ? 'SV' : a.kind === 'GOVERNANCE_APPROVAL' ? 'GA' : 'DSA');
    const at = this.now();
    if (a.kind === 'SCIENTIFIC_VALIDATION') {
      this.db.run('INSERT INTO scientific_validation (id, rule_change_id, actor_id, at, verdict, reference, evidence_reference, qualification_reference) VALUES (?,?,?,?,?,?,?,?)', id, a.ruleChangeId, a.actorId, at, a.verdict, a.reference, a.evidenceReference, a.qualificationReference);
    } else if (a.kind === 'GOVERNANCE_APPROVAL') {
      this.db.run('INSERT INTO governance_approval (id, rule_change_id, actor_id, at, verdict, reference, evidence_reference, role_assignment_id) VALUES (?,?,?,?,?,?,?,?)', id, a.ruleChangeId, a.actorId, at, a.verdict, a.reference, a.evidenceReference, roleAssignmentId);
    } else {
      this.db.run('INSERT INTO data_steward_approval (id, rule_change_id, actor_id, at, verdict, reference, evidence_reference) VALUES (?,?,?,?,?,?,?)', id, a.ruleChangeId, a.actorId, at, a.verdict, a.reference, a.evidenceReference);
    }
    this.audit(a.actorId, 'rule_change', a.ruleChangeId, `${a.kind}_${a.verdict}`, { attestationId: id, reference: a.reference });
    return { ...a, id, at };
  }

  ruleSetProducedBy(changeId: string): RuleSet | undefined {
    const r = this.db.get<Record<string, string | number | null>>('SELECT * FROM rule_set WHERE produced_by_change_id = ?', changeId);
    return r ? this.mapRuleSet(r) : undefined;
  }

  // ------------------------------------------------------------ decisions

  decisionStatus(decisionId: string): DecisionStatus {
    const r = this.db.get<{ status: string }>('SELECT status FROM decision_state_event WHERE decision_id = ? ORDER BY at DESC, rowid DESC LIMIT 1', decisionId);
    return (r?.status ?? 'DRAFT') as DecisionStatus;
  }

  pushState(decisionId: string, status: DecisionStatus, actorId: string | null, note: string | null = null): void {
    this.db.run('INSERT INTO decision_state_event (id, decision_id, status, at, actor_id, note) VALUES (?,?,?,?,?,?)', this.id('DSE'), decisionId, status, this.now(), actorId, note);
    this.audit(actorId, 'decision', decisionId, `STATE_${status}`, { note });
  }

  stateHistory(decisionId: string) {
    return this.db.all<{ status: string; at: string; actor_id: string | null; note: string | null }>(
      'SELECT status, at, actor_id, note FROM decision_state_event WHERE decision_id = ? ORDER BY at ASC, rowid ASC',
      decisionId,
    ).map((r) => ({ status: r.status as DecisionStatus, at: r.at, actorId: r.actor_id, note: r.note }));
  }

  nextDecisionId(isSynthetic: boolean): string {
    const year = this.clock().getUTCFullYear();
    const prefix = isSynthetic ? `AG-DEMO-${year}-` : `AG-${year}-`;
    const r = this.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM decision WHERE id LIKE ?', `${prefix}%`);
    return `${prefix}${String((r?.n ?? 0) + 1).padStart(4, '0')}`;
  }
}

export function seedRegistry(repo: Repo): void {
  const db = repo.db;
  for (const v of VARIABLES) {
    db.run(
      'INSERT OR IGNORE INTO variable (code, name, canonical_unit, allowed_units_json, physical_min, physical_max, description, open_note) VALUES (?,?,?,?,?,?,?,?)',
      v.code, v.name, v.canonicalUnit, j(v.allowedUnits), v.physicalMin, v.physicalMax, v.description, v.openNote,
    );
  }
  for (const prof of Object.values(BASELINE_PROFILES)) {
    db.run(
      'INSERT OR IGNORE INTO decision_type (code, title, checklist_json, capacity_dependency, applicable_env_checks_json, declared_maturity, source) VALUES (?,?,?,?,?,?,?)',
      prof.code, prof.title, j(prof.checklist), prof.capacityDependency, j(prof.applicableEnvironmentalChecks), prof.declaredMaturity, 'Architecture Review v0.3.3 §1.3, §3.0, §4.3',
    );
    for (const r of prof.moduleRoles) {
      db.run('INSERT OR IGNORE INTO module_role (decision_type, module, priority, effect, source) VALUES (?,?,?,?,?)', prof.code, r.module, r.priority, r.effect, r.source);
    }
  }
}
