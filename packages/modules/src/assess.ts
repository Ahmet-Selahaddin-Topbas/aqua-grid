/**
 * Builds per-option module results for the engine. Module code is the only place where inputs are read;
 * the engine itself only sees the results.
 */
import type {
  CheckResult,
  ConstraintModuleResult,
  ConstraintState,
  CriticalItemPolicy,
  DataSource,
  InformationalModuleResult,
  ModuleCode,
  Observation,
  OptionAssessment,
  OptionInput,
  PreferenceModuleResult,
  ReferenceValue,
  ResolvedProfile,
  RuleSet,
  ThresholdRule,
  VariableDef,
} from '@aqua-grid/domain';
import { LABELS } from '@aqua-grid/domain';
import { acceptance, latestByVariable, validateWithContext, type GateContext } from '@aqua-grid/validation';
import { headroomRatio } from './formulas.ts';
import { LOAD_METHODS, NP_PRESSURE_METHODS, PREFERENCE_METHODS } from './methods.ts';

export interface DetectionInput {
  id: string;
  sampleLabel: string;
  sampleType: string;
  quantity: number | null;
  quantityUnit: string | null;
  classes: { className: string; count: number; meanConfidence: number | null }[];
  model: { name: string | null; version: string | null; confidenceThreshold: number | null; calibrationStatus: string | null };
}

export interface AssessmentContext {
  profile: ResolvedProfile;
  ruleSet: RuleSet;
  observations: Observation[];
  variables: VariableDef[];
  sources: DataSource[];
  now: Date;
  cageId: string | null;
  capacity: ReferenceValue | null;
  detection?: DetectionInput | null;
}

export function capacityStatus(capacity: ReferenceValue | null): { verified: boolean; reason: string } {
  if (!capacity) return { verified: false, reason: 'no carrying-capacity reference value configured' };
  if (capacity.status !== 'ACTIVE') return { verified: false, reason: `capacity reference is ${capacity.status}` };
  if (!capacity.verified) return { verified: false, reason: 'capacity reference is not verified' };
  if (capacity.dataStatus === 'ESTIMATED' || capacity.dataStatus === 'PROXY') {
    return { verified: false, reason: `capacity is ${capacity.dataStatus}; it must always be verified (TR-2, TR-16)` };
  }
  return { verified: true, reason: 'verified capacity reference' };
}

function stateFor(rule: { direction: 'HIGH_IS_BAD' | 'LOW_IS_BAD'; amberAt: number; redAt: number }, value: number): ConstraintState {
  if (rule.direction === 'HIGH_IS_BAD') {
    if (value >= rule.redAt) return 'RED';
    if (value >= rule.amberAt) return 'AMBER';
    return 'GREEN';
  }
  if (value <= rule.redAt) return 'RED';
  if (value <= rule.amberAt) return 'AMBER';
  return 'GREEN';
}

function unavailable(checkId: string, label: string, module: ModuleCode, reason: string): CheckResult {
  return { checkId, label, module, status: 'UNAVAILABLE', state: null, value: null, unit: null, reason, source: null, synthetic: false };
}

function syntheticRefused(ctx: AssessmentContext, synthetic: boolean): boolean {
  return synthetic && ctx.ruleSet.label === 'PRODUCTION';
}

function evaluateThreshold(rule: ThresholdRule, option: OptionInput, ctx: AssessmentContext): CheckResult {
  if (syntheticRefused(ctx, rule.synthetic)) {
    return unavailable(rule.checkId, rule.label, rule.module, 'Synthetic cut-off refused under a PRODUCTION rule set.');
  }
  let value: number | null = null;
  if (rule.subject.kind === 'OPTION_PARAMETER') {
    const v = option.parameters[rule.subject.parameter];
    if (v === undefined) return unavailable(rule.checkId, rule.label, rule.module, `Option has no ${rule.subject.parameter} parameter.`);
    value = v;
  } else {
    const gate: GateContext = { observations: ctx.observations, variables: ctx.variables, sources: ctx.sources, now: ctx.now, cageId: ctx.cageId };
    const latest = latestByVariable(ctx.observations, ctx.cageId);
    const obs = latest.get(rule.subject.variableCode);
    if (!obs) return unavailable(rule.checkId, rule.label, rule.module, `No ${rule.subject.variableCode} observation.`);
    const variableCode = rule.subject.variableCode;
    const constraintPolicy: CriticalItemPolicy | undefined = ctx.profile.criticalItems.find(
      (p) => p.variableCode === variableCode && p.feeds === 'CONSTRAINT',
    );
    const validation = validateWithContext(obs, gate, constraintPolicy?.maxAgeHours ?? null);
    if (!validation.valid) {
      return unavailable(rule.checkId, rule.label, rule.module, `Input invalid: ${validation.issues.map((i) => i.message).join(' ')}`);
    }
    const acc = acceptance(obs, constraintPolicy, new Map(ctx.observations.map((o) => [o.id, o])));
    if (!acc.accepted) {
      // V-16: a constraint input that is not accepted makes the check UNAVAILABLE, never GREEN.
      return unavailable(rule.checkId, rule.label, rule.module, acc.reason ?? 'Input not accepted.');
    }
    value = obs.value;
  }
  if (value === null) return unavailable(rule.checkId, rule.label, rule.module, 'Value missing.');
  const state = stateFor(rule, value);
  return {
    checkId: rule.checkId,
    label: rule.label,
    module: rule.module,
    status: 'EVALUATED',
    state,
    value,
    unit: rule.unit,
    reason: `${value} ${rule.unit} vs AMBER at ${rule.amberAt}, RED at ${rule.redAt} (${rule.direction}).${rule.synthetic ? ' SYNTHETIC cut-off — not a real threshold.' : ''}`,
    source: rule.source,
    synthetic: rule.synthetic,
  };
}

function evaluateCapacityCheck(option: OptionInput, ctx: AssessmentContext): CheckResult {
  const label = 'Carrying capacity (Headroom)';
  const cap = capacityStatus(ctx.capacity);
  if (!cap.verified) return unavailable('CARRYING_CAPACITY', label, 'ENVIRONMENT', `No verified carrying capacity — Headroom not computed (R6a: ${cap.reason}).`);
  const methodId = ctx.ruleSet.config.loadMethodId;
  const method = methodId ? LOAD_METHODS[methodId] : undefined;
  if (!method) return unavailable('CARRYING_CAPACITY', label, 'ENVIRONMENT', 'No approved nutrient-load method (O-6) — Headroom not computed.');
  if (syntheticRefused(ctx, method.synthetic)) return unavailable('CARRYING_CAPACITY', label, 'ENVIRONMENT', 'Synthetic load method refused under PRODUCTION.');
  const rule = ctx.ruleSet.config.headroomRule;
  if (!rule) return unavailable('CARRYING_CAPACITY', label, 'ENVIRONMENT', 'No sourced Headroom cut-offs configured (O-7).');
  if (syntheticRefused(ctx, rule.synthetic)) return unavailable('CARRYING_CAPACITY', label, 'ENVIRONMENT', 'Synthetic Headroom cut-offs refused under PRODUCTION.');
  const load = method.compute(option, { latest: latestByVariable(ctx.observations, ctx.cageId) });
  if ('unavailable' in load) return unavailable('CARRYING_CAPACITY', label, 'ENVIRONMENT', load.unavailable);
  const ratio = headroomRatio(ctx.capacity!.value, load.value);
  const state = stateFor({ direction: 'LOW_IS_BAD', amberAt: rule.amberBelowRatio, redAt: rule.redBelowRatio }, ratio);
  const synthetic = method.synthetic || rule.synthetic || ctx.capacity!.isSynthetic;
  return {
    checkId: 'CARRYING_CAPACITY',
    label,
    module: 'ENVIRONMENT',
    status: 'EVALUATED',
    state,
    value: Math.round(ratio * 1e6) / 1e6,
    unit: 'ratio',
    reason: `Headroom Ratio = (${ctx.capacity!.value} − ${load.value}) / ${ctx.capacity!.value}.${synthetic ? ' SYNTHETIC capacity/load/cut-offs.' : ''}`,
    source: rule.source,
    synthetic,
  };
}

function evaluateNpPressure(option: OptionInput, ctx: AssessmentContext): CheckResult {
  const label = 'N/P pressure';
  const methods = Object.values(NP_PRESSURE_METHODS);
  if (methods.length === 0) {
    return unavailable('NP_PRESSURE', label, 'ENVIRONMENT', 'No sourced, specialist-reviewed N/P method or coefficients (O-6, TR-4).');
  }
  // A real method would also need a sourced cut-off; none exists.
  void option;
  void ctx;
  return unavailable('NP_PRESSURE', label, 'ENVIRONMENT', 'No sourced N/P pressure cut-offs (O-7).');
}

export function evaluateEnvironment(option: OptionInput, ctx: AssessmentContext): ConstraintModuleResult {
  // NOT_CRITICAL does not mean NOT_APPLICABLE: where Environment is a constraint, the capacity check stays applicable
  // (and counts toward completeness) unless the profile records capacity as NOT_APPLICABLE.
  const envRole = ctx.profile.moduleRoles.find((r) => r.module === 'ENVIRONMENT');
  const checkIds = [...ctx.profile.applicableEnvironmentalChecks];
  if (envRole?.effect === 'CONSTRAINT' && ctx.profile.capacityDependency !== 'NOT_APPLICABLE' && !checkIds.includes('CARRYING_CAPACITY')) {
    checkIds.push('CARRYING_CAPACITY');
  }
  const checks: CheckResult[] = checkIds.map((checkId) => {
    if (checkId === 'CARRYING_CAPACITY') return evaluateCapacityCheck(option, ctx);
    if (checkId === 'NP_PRESSURE') return evaluateNpPressure(option, ctx);
    const rule = ctx.ruleSet.config.thresholds.find((t) => t.checkId === checkId && t.module === 'ENVIRONMENT');
    if (!rule) return unavailable(checkId, checkId, 'ENVIRONMENT', 'No sourced, site-specific cut-off configured (O-7).');
    return evaluateThreshold(rule, option, ctx);
  });
  const notes: string[] = [];
  if (checks.length === 0) notes.push('No environmental checks are defined for this decision type (O-23).');
  const anyEvaluated = checks.some((c) => c.status === 'EVALUATED');
  return { kind: 'CONSTRAINT_CHECKS', module: 'ENVIRONMENT', status: anyEvaluated ? 'OK' : 'UNAVAILABLE', checks, notes };
}

export function evaluatePreference(module: ModuleCode, option: OptionInput, ctx: AssessmentContext): PreferenceModuleResult {
  const approved = ctx.ruleSet.config.approvedMethods.filter((m) => m.module === module);
  const latest = latestByVariable(ctx.observations, ctx.cageId);
  const candidates = Object.values(PREFERENCE_METHODS).filter((m) => m.module === module);
  const approvedMethod = candidates.find((m) => approved.some((a) => a.methodId === m.id));
  const method = approvedMethod ?? candidates.find((m) => !m.synthetic);

  if (!method) {
    return {
      kind: 'PREFERENCE_VALUE',
      module,
      status: 'UNAVAILABLE',
      methodId: null,
      methodApproved: false,
      rawValue: null,
      unit: null,
      direction: null,
      reason:
        module === 'PRODUCTION'
          ? 'No sourced, specialist-reviewed Production methodology exists (O-5, TR-3). Production is UNAVAILABLE.'
          : `No ${module} methodology registered.`,
      synthetic: false,
    };
  }
  if (approvedMethod && syntheticRefused(ctx, approvedMethod.synthetic)) {
    return {
      kind: 'PREFERENCE_VALUE', module, status: 'UNAVAILABLE', methodId: method.id, methodApproved: false, rawValue: null, unit: method.unit,
      direction: method.direction, reason: 'Synthetic method refused under a PRODUCTION rule set.', synthetic: true,
    };
  }
  const r = method.compute(option, { latest });
  if ('unavailable' in r) {
    return {
      kind: 'PREFERENCE_VALUE', module, status: 'UNAVAILABLE', methodId: method.id, methodApproved: Boolean(approvedMethod), rawValue: null,
      unit: method.unit, direction: method.direction, reason: r.unavailable, synthetic: method.synthetic,
    };
  }
  const isApproved = Boolean(approvedMethod);
  return {
    kind: 'PREFERENCE_VALUE',
    module,
    status: 'OK',
    methodId: method.id,
    methodApproved: isApproved,
    rawValue: r.value,
    unit: method.unit,
    direction: method.direction,
    reason: isApproved
      ? `${method.description}${method.synthetic ? ` ${LABELS.syntheticMethod}.` : ''}`
      : `${method.description} Shown for information; not an approved preference methodology in this rule set, so it cannot rank options.`,
    synthetic: method.synthetic,
  };
}

/** TR-13: detection ≠ quality interpretation ≠ regulatory consequence. */
export function evaluateDetection(detection: DetectionInput): InformationalModuleResult {
  const total = detection.classes.reduce((s, c) => s + c.count, 0);
  const densityDefined = detection.quantity !== null && detection.quantityUnit !== null;
  const density = densityDefined ? total / (detection.quantity as number) : null;
  return {
    kind: 'INFORMATIONAL',
    module: 'QUALITY',
    status: 'INFORMATIONAL',
    summary: `Detection: ${total} particle(s) in sample "${detection.sampleLabel}". ${
      densityDefined ? `Density ${density} per ${detection.quantityUnit}.` : 'Density not computed: sample quantity or unit not defined (O-13).'
    } No sourced quality/harvest rule exists (TR-13) — interpretation is INFORMATIONAL; no rejection or approval is generated.`,
    details: {
      detectionResult: { classes: detection.classes, totalCount: total },
      density: densityDefined ? { value: density, per: detection.quantityUnit } : null,
      model: detection.model,
      qualityInterpretation: 'INFORMATIONAL',
      regulatoryConsequence: 'NONE — requires an official threshold or validated institutional rule (TR-13, Q-10).',
    },
  };
}

export function assessOptions(ctx: AssessmentContext, options: OptionInput[]): OptionAssessment[] {
  return options.map((option) => {
    const modules: OptionAssessment['modules'] = {};
    for (const role of ctx.profile.moduleRoles) {
      if (role.effect === 'NOT_APPLICABLE') continue;
      switch (role.module) {
        case 'ENVIRONMENT':
          modules.ENVIRONMENT = evaluateEnvironment(option, ctx);
          break;
        case 'PRODUCTION':
          modules.PRODUCTION = evaluatePreference('PRODUCTION', option, ctx);
          break;
        case 'ECONOMY':
          modules.ECONOMY = evaluatePreference('ECONOMY', option, ctx);
          break;
        case 'QUALITY':
          modules.QUALITY = ctx.detection
            ? evaluateDetection(ctx.detection)
            : { kind: 'INFORMATIONAL', module: 'QUALITY', status: 'UNAVAILABLE', summary: 'No quality input for this decision.', details: {} };
          break;
      }
    }
    return { option, modules };
  });
}
