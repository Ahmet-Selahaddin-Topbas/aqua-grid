import { describe, expect, it } from 'vitest';
import { BASELINE_PROFILES, VARIABLES, resolveProfile, type Observation, type RuleSet } from '@aqua-grid/domain';
import { assessOptions, computeFcr, evaluateDetection, FormulaError, headroom, headroomRatio, valueComparison } from '../src/index.ts';

const base: Omit<Observation, 'id' | 'variableCode' | 'value' | 'unit'> = {
  farmId: 'F', cageId: 'C1', observedAt: '2026-12-01T08:00:00Z', recordedAt: '2026-12-01T08:00:00Z', sourceId: 'S1',
  dataStatus: 'MEASURED', qualityStatus: 'VALID', isSynthetic: true, derivation: null, supersedesId: null,
};

describe('Formulas stated by the documents', () => {
  it('FCR = feed supplied / biomass gain, DERIVED with provenance and the O-14 note', () => {
    const r = computeFcr({ ...base, id: 'f', variableCode: 'FEED_SUPPLIED', value: 1.2, unit: 't' }, { ...base, id: 'g', variableCode: 'BIOMASS_GAIN', value: 800, unit: 'kg' }, 'now');
    expect(r.value).toBeCloseTo(1.5, 12);
    expect(r.dataStatus).toBe('DERIVED');
    expect(r.derivation.sourceObservationIds).toEqual(['f', 'g']);
    expect(r.derivation.note).toContain('O-14');
  });
  it('FCR refuses zero gain', () => {
    expect(() => computeFcr({ ...base, id: 'f', variableCode: 'FEED_SUPPLIED', value: 10, unit: 'kg' }, { ...base, id: 'g', variableCode: 'BIOMASS_GAIN', value: 0, unit: 'kg' }, 'now')).toThrow(FormulaError);
  });
  it('Headroom and Headroom Ratio', () => {
    expect(headroom(100, 40)).toBe(60);
    expect(headroomRatio(100, 40)).toBeCloseTo(0.6, 12);
    expect(() => headroomRatio(0, 1)).toThrow(FormulaError);
  });
  it('ΔV = processed − whole', () => {
    const r = valueComparison({ quantityKg: 1000, wholePricePerKg: 5, yieldFraction: 0.5, processedPricePerKg: 14, processingCost: 600, logisticsCost: 200, otherCost: 100 });
    expect(r.wholeValue).toBe(5000);
    expect(r.processedValue).toBe(6100);
    expect(r.deltaV).toBe(1100);
  });
});

describe('Module contracts without invented science', () => {
  const ruleSet: RuleSet = {
    id: 'RS', farmId: 'F', line: 'PROD', version: 1, label: 'PRODUCTION', producedByChangeId: null, createdAt: 'x', note: '',
    config: { thresholds: [], approvedMethods: [], weights: null, capacityReferenceId: null, headroomRule: null, loadMethodId: null, profileOverrides: {} },
  };
  const profile = resolveProfile({ ...BASELINE_PROFILES.FEEDING, applicableEnvironmentalChecks: ['CARRYING_CAPACITY', 'NP_PRESSURE', 'DO_MIN'] });
  const ctx = { profile, ruleSet, observations: [], variables: VARIABLES, sources: [], now: new Date('2026-12-01T12:00:00Z'), cageId: 'C1', capacity: null };
  const [a] = assessOptions(ctx, [{ optionId: 'o', label: 'o', parameters: { ration_kg_per_day: 100 }, synthetic: false }]);

  it('Production is UNAVAILABLE with no approved methodology (TR-3)', () => {
    const p = a!.modules.PRODUCTION!;
    expect(p.status).toBe('UNAVAILABLE');
  });
  it('Environment: no capacity, no N/P method, no cut-off → all UNAVAILABLE, never GREEN', () => {
    const env = a!.modules.ENVIRONMENT!;
    expect(env.kind).toBe('CONSTRAINT_CHECKS');
    if (env.kind === 'CONSTRAINT_CHECKS') {
      expect(env.checks.every((c) => c.status === 'UNAVAILABLE' && c.state === null)).toBe(true);
      expect(env.checks.map((c) => c.checkId)).toEqual(['CARRYING_CAPACITY', 'NP_PRESSURE', 'DO_MIN']);
    }
  });
  it('capacity: NOT_CRITICAL keeps the check applicable; only NOT_APPLICABLE removes it', () => {
    const ids = (dep: 'NOT_CRITICAL' | 'NOT_APPLICABLE') => {
      const p = { ...ctx.profile, capacityDependency: dep, applicableEnvironmentalChecks: ['DO_MIN'] };
      const [r] = assessOptions({ ...ctx, profile: p }, [{ optionId: 'o', label: 'o', parameters: {}, synthetic: false }]);
      const env = r!.modules.ENVIRONMENT!;
      return env.kind === 'CONSTRAINT_CHECKS' ? env.checks.map((c) => c.checkId) : [];
    };
    expect(ids('NOT_CRITICAL')).toEqual(['DO_MIN', 'CARRYING_CAPACITY']);
    expect(ids('NOT_APPLICABLE')).toEqual(['DO_MIN']);
  });
  it('synthetic methods are refused under a PRODUCTION rule set', () => {
    const withSynth: RuleSet = { ...ruleSet, config: { ...ruleSet.config, approvedMethods: [{ module: 'PRODUCTION', methodId: 'DEMO_SYNTHETIC_OPTION_SCORE', ruleChangeId: null }] } };
    const [r] = assessOptions({ ...ctx, ruleSet: withSynth }, [{ optionId: 'o', label: 'o', parameters: { demo_production_score: 9 }, synthetic: true }]);
    expect(r!.modules.PRODUCTION!.status).toBe('UNAVAILABLE');
  });
});

describe('Microplastic detection (TR-13)', () => {
  const det = {
    id: 'D', sampleLabel: 'S', sampleType: 'water',
    classes: [{ className: 'fiber', count: 3, meanConfidence: 0.8 }, { className: 'fragment', count: 2, meanConfidence: null }],
    model: { name: null, version: null, confidenceThreshold: null, calibrationStatus: null },
  };
  it('density only when sample quantity and unit are defined; interpretation INFORMATIONAL', () => {
    const none = evaluateDetection({ ...det, quantity: null, quantityUnit: null });
    expect(none.status).toBe('INFORMATIONAL');
    expect(none.details['density']).toBeNull();
    const withQ = evaluateDetection({ ...det, quantity: 2, quantityUnit: 'L' });
    expect(withQ.details['density']).toEqual({ value: 2.5, per: 'L' });
    expect(String(withQ.details['regulatoryConsequence'])).toContain('NONE');
  });
});
