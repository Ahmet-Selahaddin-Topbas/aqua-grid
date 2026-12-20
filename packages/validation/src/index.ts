/**
 * Validation gate (Architecture v0.3.3 §3.1 V-1…V-16, TR-16).
 * Pure functions: no I/O, no clock — `now` is passed in.
 */
import {
  toCanonical,
  type AcceptedNonMeasuredInput,
  type CriticalItemFailure,
  type CriticalItemPolicy,
  type CriticalItemReport,
  type DataSource,
  type DataStatus,
  type Observation,
  type ObservationValidation,
  type ValidationIssue,
  type VariableDef,
} from '@aqua-grid/domain';

export interface ValidateOptions {
  maxAgeHours?: number | null;
}

/** Variables whose value is text and stored in a note, not a number. */
const TEXT_VARIABLES = new Set(['OPERATOR_NOTE']);

export function validateObservation(
  obs: Observation,
  variable: VariableDef | undefined,
  source: DataSource | undefined,
  now: Date,
  opts: ValidateOptions = {},
): ObservationValidation {
  const issues: ValidationIssue[] = [];

  // 1. Missing value
  if (obs.value === null && !TEXT_VARIABLES.has(obs.variableCode)) {
    issues.push({ check: 'MISSING', message: 'Value is missing; AQUA-GRID never fills or defaults it.' });
  }

  // 2. Unit consistency
  if (!variable) {
    issues.push({ check: 'UNIT', message: `Unknown variable ${obs.variableCode}.` });
  } else if (!variable.allowedUnits.includes(obs.unit)) {
    issues.push({
      check: 'UNIT',
      message: `Unit "${obs.unit}" is not allowed for ${variable.code} (allowed: ${variable.allowedUnits.join(', ')}).`,
    });
  }

  // 3. Valid range — only bounds implied by the unit (V-5)
  if (variable && obs.value !== null && variable.allowedUnits.includes(obs.unit)) {
    const canonical = toCanonical(obs.value, obs.unit, variable.canonicalUnit);
    if (canonical === null) {
      issues.push({ check: 'UNIT', message: `No supported conversion from ${obs.unit} to ${variable.canonicalUnit}.` });
    } else {
      if (variable.physicalMin !== null && canonical < variable.physicalMin) {
        issues.push({ check: 'RANGE', message: `${variable.code} below physical bound ${variable.physicalMin} ${variable.canonicalUnit}.` });
      }
      if (variable.physicalMax !== null && canonical > variable.physicalMax) {
        issues.push({ check: 'RANGE', message: `${variable.code} above physical bound ${variable.physicalMax} ${variable.canonicalUnit}.` });
      }
    }
  }

  // 4. Timestamp validity
  const observed = Date.parse(obs.observedAt);
  if (Number.isNaN(observed)) {
    issues.push({ check: 'TIMESTAMP', message: 'Observed timestamp is not a valid date.' });
  } else if (observed > now.getTime()) {
    issues.push({ check: 'TIMESTAMP', message: 'Observed timestamp is in the future.' });
  } else if (opts.maxAgeHours != null) {
    const ageHours = (now.getTime() - observed) / 3_600_000;
    if (ageHours > opts.maxAgeHours) {
      issues.push({
        check: 'TIMESTAMP',
        message: `Observation is ${ageHours.toFixed(1)} h old; maximum allowed age is ${opts.maxAgeHours} h.`,
      });
    }
  }

  // 5. Source / sensor quality
  if (!source) {
    issues.push({ check: 'SOURCE_QUALITY', message: `Unknown data source ${obs.sourceId}.` });
  } else if (source.qualityStatus === 'INVALID') {
    issues.push({ check: 'SOURCE_QUALITY', message: `Data source "${source.name}" is marked INVALID.` });
  }
  if (obs.qualityStatus === 'INVALID') {
    issues.push({ check: 'SOURCE_QUALITY', message: 'Observation is marked INVALID.' });
  } else if (obs.qualityStatus === 'SUSPECT') {
    issues.push({ check: 'SOURCE_QUALITY', message: 'Observation is marked SUSPECT and cannot satisfy a check.' });
  }

  return { observationId: obs.id, variableCode: obs.variableCode, valid: issues.length === 0, issues };
}

/** Observations that are not superseded by a later correction. */
export function currentObservations(all: Observation[]): Observation[] {
  const superseded = new Set(all.map((o) => o.supersedesId).filter((x): x is string => x !== null));
  return all.filter((o) => !superseded.has(o.id));
}

/** Latest current observation per variable for a cage (cage-specific first, then farm-level). */
export function latestByVariable(all: Observation[], cageId: string | null): Map<string, Observation> {
  const map = new Map<string, Observation>();
  const candidates = currentObservations(all).filter((o) => o.cageId === cageId || o.cageId === null);
  const sorted = [...candidates].sort((a, b) => {
    // cage-specific wins over farm-level; then newest observedAt; then newest recordedAt
    const scope = Number(a.cageId === null) - Number(b.cageId === null);
    if (scope !== 0) return scope;
    const t = Date.parse(b.observedAt) - Date.parse(a.observedAt);
    if (t !== 0) return t;
    return Date.parse(b.recordedAt) - Date.parse(a.recordedAt);
  });
  for (const o of sorted) if (!map.has(o.variableCode)) map.set(o.variableCode, o);
  return map;
}

export interface ChainResult {
  /** Non-measured statuses anywhere in the chain (ESTIMATED / PROXY). */
  uncertainStatuses: DataStatus[];
  broken: boolean;
  missingSourceIds: string[];
}

/** TR-16: DERIVED keeps its label; uncertainty is tracked through the full source chain. */
export function chainUncertainty(obs: Observation, byId: Map<string, Observation>, seen = new Set<string>()): ChainResult {
  if (seen.has(obs.id)) return { uncertainStatuses: [], broken: true, missingSourceIds: [] };
  seen.add(obs.id);
  if (obs.dataStatus === 'ESTIMATED' || obs.dataStatus === 'PROXY') {
    return { uncertainStatuses: [obs.dataStatus], broken: false, missingSourceIds: [] };
  }
  if (obs.dataStatus !== 'DERIVED') return { uncertainStatuses: [], broken: false, missingSourceIds: [] };
  if (!obs.derivation || obs.derivation.sourceObservationIds.length === 0) {
    return { uncertainStatuses: [], broken: true, missingSourceIds: [] };
  }
  const statuses = new Set<DataStatus>();
  let broken = false;
  const missing: string[] = [];
  for (const id of obs.derivation.sourceObservationIds) {
    const src = byId.get(id);
    if (!src) {
      broken = true;
      missing.push(id);
      continue;
    }
    const r = chainUncertainty(src, byId, seen);
    r.uncertainStatuses.forEach((s) => statuses.add(s));
    broken ||= r.broken;
    missing.push(...r.missingSourceIds);
  }
  return { uncertainStatuses: [...statuses].sort(), broken, missingSourceIds: missing };
}

/** 6. Cross-variable consistency — structural rules only; no invented tolerances. */
export function crossVariableIssues(obs: Observation, latest: Map<string, Observation>, byId: Map<string, Observation>): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (obs.dataStatus === 'DERIVED') {
    const chain = chainUncertainty(obs, byId);
    if (chain.broken) {
      issues.push({
        check: 'CROSS_VARIABLE',
        message: `DERIVED value has a broken source chain${chain.missingSourceIds.length ? ` (missing ${chain.missingSourceIds.join(', ')})` : ''}.`,
      });
    }
    for (const id of obs.derivation?.sourceObservationIds ?? []) {
      const src = byId.get(id);
      if (src && (src.qualityStatus === 'INVALID' || src.qualityStatus === 'SUSPECT')) {
        issues.push({ check: 'CROSS_VARIABLE', message: `Source observation ${id} is ${src.qualityStatus}.` });
      }
    }
  }
  if (obs.variableCode === 'MORTALITY_COUNT' || obs.variableCode === 'FISH_COUNT') {
    const dead = latest.get('MORTALITY_COUNT');
    const count = latest.get('FISH_COUNT');
    if (dead?.value != null && count?.value != null && dead.value > count.value) {
      issues.push({ check: 'CROSS_VARIABLE', message: 'Mortality count exceeds fish count.' });
    }
  }
  return issues;
}

export interface GateContext {
  observations: Observation[];
  variables: VariableDef[];
  sources: DataSource[];
  now: Date;
  cageId: string | null;
}

export function validateWithContext(obs: Observation, ctx: GateContext, maxAgeHours: number | null = null): ObservationValidation {
  const variable = ctx.variables.find((v) => v.code === obs.variableCode);
  const source = ctx.sources.find((s) => s.id === obs.sourceId);
  const base = validateObservation(obs, variable, source, ctx.now, { maxAgeHours });
  const byId = new Map(ctx.observations.map((o) => [o.id, o]));
  const latest = latestByVariable(ctx.observations, ctx.cageId);
  const cross = crossVariableIssues(obs, latest, byId);
  const issues = [...base.issues, ...cross];
  return { ...base, issues, valid: issues.length === 0 };
}

/** Non-measured statuses that a value carries (own status or through its DERIVED chain). */
export function nonMeasuredStatuses(obs: Observation, byId: Map<string, Observation>): DataStatus[] {
  return chainUncertainty(obs, byId).uncertainStatuses;
}

/** TR-16 / V-9…V-13: is this observation acceptable for the given policy? */
export function acceptance(
  obs: Observation,
  policy: CriticalItemPolicy | undefined,
  byId: Map<string, Observation>,
): { accepted: boolean; nonMeasured: DataStatus[]; reason: string | null } {
  const nonMeasured = nonMeasuredStatuses(obs, byId);
  if (nonMeasured.length === 0) return { accepted: true, nonMeasured, reason: null };
  if (!policy) {
    return { accepted: false, nonMeasured, reason: `Non-measured input (${nonMeasured.join(', ')}) with no declared acceptance policy (TR-16).` };
  }
  if (!policy.approvalReference) {
    return { accepted: false, nonMeasured, reason: `Acceptance of ${nonMeasured.join(', ')} declared but not approved (TR-16).` };
  }
  const missing = nonMeasured.filter((s) => !policy.acceptedStatuses.includes(s));
  if (missing.length > 0) {
    return { accepted: false, nonMeasured, reason: `Status ${missing.join(', ')} is not accepted for ${obs.variableCode} in this decision type (TR-16).` };
  }
  return { accepted: true, nonMeasured, reason: null };
}

/** V-3: evaluate the critical items of a decision type. Any failure leads to HOLD. */
export function evaluateCriticalItems(policies: CriticalItemPolicy[], ctx: GateContext): CriticalItemReport {
  const latest = latestByVariable(ctx.observations, ctx.cageId);
  const byId = new Map(ctx.observations.map((o) => [o.id, o]));
  const failures: CriticalItemFailure[] = [];
  const accepted: AcceptedNonMeasuredInput[] = [];
  const used: string[] = [];

  for (const policy of policies) {
    if (policy.variableCode === 'CARRYING_CAPACITY') {
      // Capacity is a verified reference value, never an observation (TR-2, V-13).
      continue;
    }
    const obs = latest.get(policy.variableCode);
    if (!obs) {
      failures.push({ variableCode: policy.variableCode, reasons: ['No observation available (MISSING).'] });
      continue;
    }
    used.push(obs.id);
    const validation = validateWithContext(obs, ctx, policy.maxAgeHours);
    const reasons = validation.issues.map((i) => `${i.check}: ${i.message}`);
    const acc = acceptance(obs, policy, byId);
    if (!acc.accepted && acc.reason) reasons.push(acc.reason);
    if (reasons.length > 0) {
      failures.push({ variableCode: policy.variableCode, reasons });
      continue;
    }
    if (acc.nonMeasured.length > 0) {
      accepted.push({
        variableCode: policy.variableCode,
        observationId: obs.id,
        dataStatus: obs.dataStatus,
        chainUncertainty: acc.nonMeasured,
        feeds: policy.feeds,
        approvalReference: policy.approvalReference,
      });
    }
  }

  return {
    failures,
    acceptedNonMeasured: accepted,
    usedObservationIds: used,
    requiresUncertaintyAcknowledgement: accepted.some((a) => a.feeds !== 'CONTEXT'),
  };
}
