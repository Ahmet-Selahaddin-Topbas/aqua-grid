import type {
  CheckResult,
  ConstraintState,
  EngineInput,
  ModuleRole,
  OptionAssessment,
  PreferenceModuleResult,
  ResolvedProfile,
} from '@aqua-grid/domain';

export const ROLES_FEEDING: ModuleRole[] = [
  { module: 'PRODUCTION', priority: 'PRIMARY', effect: 'PREFERENCE', source: 'test' },
  { module: 'ENVIRONMENT', priority: 'SUPPORTING', effect: 'CONSTRAINT', source: 'test' },
  { module: 'QUALITY', priority: 'NONE', effect: 'NOT_APPLICABLE', source: 'test' },
  { module: 'ECONOMY', priority: 'SUPPORTING', effect: 'PREFERENCE', source: 'test' },
];

const def = { status: 'DEFINED' as const, text: 't', source: 'test' };

export function profile(over: Partial<ResolvedProfile> = {}): ResolvedProfile {
  return {
    code: 'FEEDING',
    title: 'Feeding',
    checklist: { question: def, alternatives: def, criticalInputs: def, constraints: def, humanDecision: def },
    moduleRoles: ROLES_FEEDING,
    capacityDependency: 'NOT_CRITICAL',
    criticalItems: [],
    applicableEnvironmentalChecks: ['CARRYING_CAPACITY', 'DO_CHECK'],
    declaredMaturity: 'ACTIVE',
    profileSource: 'TEST',
    maturity: 'ACTIVE',
    maturityReasons: [],
    ...over,
  };
}

export function check(checkId: string, state: ConstraintState | null): CheckResult {
  return {
    checkId,
    label: checkId,
    module: 'ENVIRONMENT',
    status: state === null ? 'UNAVAILABLE' : 'EVALUATED',
    state,
    value: null,
    unit: null,
    reason: 'test',
    source: state === null ? null : 'TEST source',
    synthetic: true,
  };
}

export function pref(module: 'PRODUCTION' | 'ECONOMY', value: number | null, approved = true, direction: 'HIGHER_IS_BETTER' | 'LOWER_IS_BETTER' = 'HIGHER_IS_BETTER'): PreferenceModuleResult {
  return {
    kind: 'PREFERENCE_VALUE',
    module,
    status: value === null ? 'UNAVAILABLE' : 'OK',
    methodId: 'TEST_METHOD',
    methodApproved: approved,
    rawValue: value,
    unit: 'u',
    direction,
    reason: 'test',
    synthetic: true,
  };
}

export function option(
  id: string,
  envStates: (ConstraintState | null)[],
  production: number | null = null,
  economy: number | null = null,
  opts: { productionApproved?: boolean; economyApproved?: boolean } = {},
): OptionAssessment {
  return {
    option: { optionId: id, label: id, parameters: {}, synthetic: true },
    modules: {
      ENVIRONMENT: {
        kind: 'CONSTRAINT_CHECKS',
        module: 'ENVIRONMENT',
        status: 'OK',
        checks: [check('CARRYING_CAPACITY', null), ...envStates.map((s, i) => check(`CHECK_${i}`, s))],
        notes: [],
      },
      PRODUCTION: pref('PRODUCTION', production, opts.productionApproved ?? true),
      ECONOMY: pref('ECONOMY', economy, opts.economyApproved ?? true, 'LOWER_IS_BETTER'),
    },
  };
}

export function input(options: OptionAssessment[], over: Partial<EngineInput> = {}): EngineInput {
  return {
    profile: profile(),
    ruleSet: { version: 1, label: 'TEST', line: 'TEST-LINE', weights: null },
    criticalItems: { failures: [], acceptedNonMeasured: [], usedObservationIds: [], requiresUncertaintyAcknowledgement: false },
    capacity: { verified: false, reason: 'none' },
    options,
    ...over,
  };
}
