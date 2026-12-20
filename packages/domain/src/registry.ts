/**
 * Baseline registry derived from Architecture Review v0.3.3:
 *  - §1.3 module roles (analysis priority × decision effect, TR-8)
 *  - §3.0 activation checklist (TR-11)
 *  - §4.3 capacity dependency
 * Nothing here is a scientific value. OPEN items stay OPEN.
 */
import type { DecisionTypeCode, MaturityState } from './enums.ts';
import type {
  ActivationChecklist,
  DecisionTypeProfile,
  ProfileOverride,
  ResolvedProfile,
  VariableDef,
} from './types.ts';

const open = (text: string, source: string) => ({ status: 'OPEN' as const, text, source });
const defined = (text: string, source: string) => ({ status: 'DEFINED' as const, text, source });

export const BASELINE_PROFILES: Record<DecisionTypeCode, DecisionTypeProfile> = {
  FEEDING: {
    code: 'FEEDING',
    title: 'Feeding — ration for one cage and period',
    checklist: {
      question: defined('Which ration should this cage receive for the period?', 'AG §3; Arch v0.3.3 §3.0'),
      alternatives: open('Ration alternatives: no sourced generation method exists (greenfield; O-5)', 'Arch v0.3.3 §3.0, P-5'),
      criticalInputs: open('Critical Feeding inputs and data age not yet defined (O-14)', 'Arch v0.3.3 §4.3'),
      constraints: open('Environment is a constraint; applicable checks and cut-offs OPEN (O-23, O-7)', 'Arch v0.3.3 §1.3, N-8'),
      humanDecision: defined('Approve, revise or reject the ration', 'PF4; TR-12'),
    },
    moduleRoles: [
      { module: 'PRODUCTION', priority: 'PRIMARY', effect: 'PREFERENCE', source: 'Arch v0.3.3 §1.3 [C: BP2F §2–3]' },
      { module: 'ENVIRONMENT', priority: 'SUPPORTING', effect: 'CONSTRAINT', source: 'Arch v0.3.3 §1.3 [C: BP2F §3]' },
      { module: 'QUALITY', priority: 'NONE', effect: 'OPEN', source: 'Arch v0.3.3 §1.3 [O-20]' },
      { module: 'ECONOMY', priority: 'SUPPORTING', effect: 'PREFERENCE', source: 'Arch v0.3.3 §1.3 [T]' },
    ],
    capacityDependency: 'OPEN',
    criticalItems: [],
    applicableEnvironmentalChecks: [],
    declaredMaturity: 'DESIGNED',
    profileSource: 'BASELINE',
  },
  MARINE_CAPACITY_NP: {
    code: 'MARINE_CAPACITY_NP',
    title: 'Marine capacity / N-P environmental pressure',
    checklist: {
      question: open('Operational question not defined (O-19a)', 'Arch v0.3.3 §3.0'),
      alternatives: open('Alternatives not defined (O-19a)', 'Arch v0.3.3 §3.0'),
      criticalInputs: open('Verified capacity + N/P inputs after method review (O-6, O-24)', 'Arch v0.3.3 §4.3'),
      constraints: open('Environmental checks; cut-offs OPEN (O-7)', 'Arch v0.3.3 §3.0'),
      humanDecision: open('Human decision not defined (O-19a)', 'Arch v0.3.3 §3.0'),
    },
    moduleRoles: [
      { module: 'PRODUCTION', priority: 'SUPPORTING', effect: 'CONTEXT', source: 'Arch v0.3.3 §1.3 [T]' },
      { module: 'ENVIRONMENT', priority: 'PRIMARY', effect: 'OPEN', source: 'Arch v0.3.3 §1.3 [O]' },
      { module: 'QUALITY', priority: 'NONE', effect: 'NOT_APPLICABLE', source: 'Arch v0.3.3 §1.3 [T]' },
      { module: 'ECONOMY', priority: 'NONE', effect: 'OPEN', source: 'Arch v0.3.3 §1.3 [O]' },
    ],
    capacityDependency: 'CRITICAL',
    criticalItems: [],
    applicableEnvironmentalChecks: ['CARRYING_CAPACITY', 'NP_PRESSURE'],
    declaredMaturity: 'DESIGNED',
    profileSource: 'BASELINE',
  },
  VALUE_CREATION: {
    code: 'VALUE_CREATION',
    title: 'Value creation — whole fish vs processed',
    checklist: {
      question: defined('Sell whole or process?', 'AG §3; BP2F §3'),
      alternatives: open('Whole fish defined; processed form(s) OPEN (O-25)', 'Arch v0.3.3 §3.0'),
      criticalInputs: defined('Q, Pw, Y, Pp, Cp, Cl, Cv (Cv meaning OPEN, O-27)', 'BP2F §3'),
      constraints: open('Quality and Environment effects OPEN (O-26, TR-10)', 'Arch v0.3.3 §3.0'),
      humanDecision: defined('Approve, revise or reject the chosen form', 'PF4; TR-12'),
    },
    moduleRoles: [
      { module: 'PRODUCTION', priority: 'SUPPORTING', effect: 'CONTEXT', source: 'Arch v0.3.3 §1.3 [T]' },
      { module: 'ENVIRONMENT', priority: 'NONE', effect: 'OPEN', source: 'Arch v0.3.3 §1.3 [O]' },
      { module: 'QUALITY', priority: 'SUPPORTING', effect: 'OPEN', source: 'Arch v0.3.3 §1.3 [O: TR-10]' },
      { module: 'ECONOMY', priority: 'PRIMARY', effect: 'PREFERENCE', source: 'Arch v0.3.3 §1.3 [C: BP2F §3]' },
    ],
    capacityDependency: 'OPEN',
    criticalItems: [],
    applicableEnvironmentalChecks: [],
    declaredMaturity: 'DESIGNED',
    profileSource: 'BASELINE',
  },
  MICROPLASTIC_QUALITY: {
    code: 'MICROPLASTIC_QUALITY',
    title: 'Microplastic / quality',
    checklist: {
      question: open('Candidate: harvest-quality decision — not defined (O-19b)', 'Arch v0.3.3 §3.0, TR-13'),
      alternatives: open('Alternatives not defined (O-19b)', 'Arch v0.3.3 §3.0'),
      criticalInputs: open('Detection result + sample metadata; units OPEN (O-13)', 'Arch v0.3.3 §3.0'),
      constraints: open('Quality rules only from official/validated sources; none configured', 'MDP §3C; TR-13'),
      humanDecision: open('Human decision not defined (O-19b)', 'Arch v0.3.3 §3.0'),
    },
    moduleRoles: [
      { module: 'PRODUCTION', priority: 'NONE', effect: 'NOT_APPLICABLE', source: 'Arch v0.3.3 §1.3 [T]' },
      { module: 'ENVIRONMENT', priority: 'NONE', effect: 'OPEN', source: 'Arch v0.3.3 §1.3 [O]' },
      { module: 'QUALITY', priority: 'PRIMARY', effect: 'OPEN', source: 'Arch v0.3.3 §1.3 [O]' },
      { module: 'ECONOMY', priority: 'NONE', effect: 'OPEN', source: 'Arch v0.3.3 §1.3 [O]' },
    ],
    capacityDependency: 'OPEN',
    criticalItems: [],
    applicableEnvironmentalChecks: [],
    declaredMaturity: 'ASSESSMENT_ONLY',
    profileSource: 'BASELINE',
  },
};

export function checklistOpenItems(checklist: ActivationChecklist): string[] {
  return (Object.entries(checklist) as [string, { status: string; text: string }][])
    .filter(([, item]) => item.status === 'OPEN')
    .map(([key, item]) => `${key}: ${item.text}`);
}

/**
 * D-3/D-4: a type is ACTIVE only when all five checklist items are defined
 * and no module has decision effect OPEN. A declared ACTIVE that fails is downgraded to DESIGNED.
 */
export function resolveMaturity(profile: DecisionTypeProfile): { maturity: MaturityState; reasons: string[] } {
  if (profile.declaredMaturity !== 'ACTIVE') {
    return { maturity: profile.declaredMaturity, reasons: [`Declared ${profile.declaredMaturity}`] };
  }
  const reasons = [
    ...checklistOpenItems(profile.checklist).map((s) => `Checklist OPEN — ${s}`),
    ...profile.moduleRoles.filter((r) => r.effect === 'OPEN').map((r) => `Module ${r.module} decision effect is OPEN`),
  ];
  if (reasons.length > 0) return { maturity: 'DESIGNED', reasons: ['ACTIVE refused (D-4)', ...reasons] };
  return { maturity: 'ACTIVE', reasons: ['Activation checklist complete; no OPEN decision effect'] };
}

export function applyOverride(
  base: DecisionTypeProfile,
  override: ProfileOverride | undefined,
  label: 'DEMO' | 'TEST' | 'PRODUCTION',
): DecisionTypeProfile {
  if (!override) return base;
  if (label === 'PRODUCTION') {
    // Profile overrides are a synthetic DEMO/TEST device only; PRODUCTION profiles change through governance.
    return base;
  }
  return {
    ...base,
    moduleRoles: override.moduleRoles ?? base.moduleRoles,
    checklist: override.checklist ?? base.checklist,
    capacityDependency: override.capacityDependency ?? base.capacityDependency,
    applicableEnvironmentalChecks: override.applicableEnvironmentalChecks ?? base.applicableEnvironmentalChecks,
    declaredMaturity: override.declaredMaturity ?? base.declaredMaturity,
    profileSource: label,
  };
}

export function resolveProfile(profile: DecisionTypeProfile): ResolvedProfile {
  const { maturity, reasons } = resolveMaturity(profile);
  return { ...profile, maturity, maturityReasons: reasons };
}

/** Variable catalogue. Bounds are only those implied by the unit (V-5): no biological ranges are invented. */
export const VARIABLES: VariableDef[] = [
  v('BIOMASS', 'Cage biomass', 'kg', ['kg', 't'], 0, null, 'Standing biomass of the cage.'),
  v('AVG_WEIGHT', 'Average fish weight', 'g', ['g', 'kg'], 0, null, 'Mean individual weight.'),
  v('FISH_COUNT', 'Fish count', 'count', ['count'], 0, null, 'Number of fish in the cage.'),
  v('FEED_SUPPLIED', 'Feed supplied in period', 'kg', ['kg', 't'], 0, null, 'Feed delivered to the cage in the period.'),
  v('BIOMASS_GAIN', 'Biomass gain in period', 'kg', ['kg', 't'], null, null, 'Biomass gain used for FCR.', 'Definition OPEN (O-14): with or without dead-fish biomass. Values are used as supplied.'),
  v('MORTALITY_COUNT', 'Mortality in period', 'count', ['count'], 0, null, 'Dead fish recorded in the period.'),
  v('DO', 'Dissolved oxygen', 'mg/L', ['mg/L'], 0, null, 'Dissolved oxygen at the cage.'),
  v('WATER_TEMP', 'Water temperature', '°C', ['°C'], null, null, 'Water temperature at the cage.'),
  v('SALINITY', 'Salinity', 'PSU', ['PSU'], 0, null, 'Salinity.'),
  v('TURBIDITY', 'Turbidity', 'NTU', ['NTU'], 0, null, 'Turbidity.'),
  v('CHLOROPHYLL_A', 'Chlorophyll-a', 'µg/L', ['µg/L'], 0, null, 'Chlorophyll-a concentration.'),
  v('DIN', 'Dissolved inorganic nitrogen', 'µmol/L', ['µmol/L'], 0, null, 'DIN.'),
  v('DIP', 'Dissolved inorganic phosphorus', 'µmol/L', ['µmol/L'], 0, null, 'DIP.'),
  v('FEED_PRICE', 'Feed price', 'EUR/kg', ['EUR/kg'], 0, null, 'Price of the feed in use.'),
  v('FCR', 'Feed conversion ratio', 'ratio', ['ratio'], 0, null, 'FCR = feed supplied / biomass gain (DERIVED).', 'Inherits the O-14 biomass-gain definition.'),
  v('OPERATOR_NOTE', 'Operator observation', 'text', ['text'], null, null, 'Free-text operator observation stored as a data item (P-9).'),
];

function v(
  code: string,
  name: string,
  canonicalUnit: string,
  allowedUnits: string[],
  physicalMin: number | null,
  physicalMax: number | null,
  description: string,
  openNote: string | null = null,
): VariableDef {
  return { code, name, canonicalUnit, allowedUnits, physicalMin, physicalMax, description, openNote };
}

/** Explicitly supported unit conversions to the canonical unit. */
export const UNIT_FACTORS: Record<string, Record<string, number>> = {
  kg: { kg: 1, t: 1000, g: 0.001 },
  g: { g: 1, kg: 1000 },
};

export function toCanonical(value: number, unit: string, canonicalUnit: string): number | null {
  if (unit === canonicalUnit) return value;
  const factor = UNIT_FACTORS[canonicalUnit]?.[unit];
  return factor === undefined ? null : value * factor;
}
