import { describe, expect, it } from 'vitest';
import { VARIABLES, type DataSource, type Observation } from '@aqua-grid/domain';
import { chainUncertainty, evaluateCriticalItems, latestByVariable, validateObservation, validateWithContext } from '../src/index.ts';

const now = new Date('2026-12-01T12:00:00Z');
const sources: DataSource[] = [
  { id: 'S1', name: 'Probe', type: 'SENSOR', qualityStatus: 'VALID', isSynthetic: true },
  { id: 'BAD', name: 'Broken probe', type: 'SENSOR', qualityStatus: 'INVALID', isSynthetic: true },
];
const variable = (code: string) => VARIABLES.find((v) => v.code === code)!;

let n = 0;
function obs(over: Partial<Observation>): Observation {
  n += 1;
  return {
    id: `O${n}`,
    farmId: 'F',
    cageId: 'C1',
    variableCode: 'DO',
    value: 7,
    unit: 'mg/L',
    observedAt: '2026-12-01T08:00:00Z',
    recordedAt: '2026-12-01T08:05:00Z',
    sourceId: 'S1',
    dataStatus: 'MEASURED',
    qualityStatus: 'VALID',
    isSynthetic: true,
    derivation: null,
    supersedesId: null,
    ...over,
  };
}

describe('Six validation checks', () => {
  it('passes a clean measurement', () => {
    expect(validateObservation(obs({}), variable('DO'), sources[0], now).valid).toBe(true);
  });
  it('1 missing value', () => {
    const r = validateObservation(obs({ value: null }), variable('DO'), sources[0], now);
    expect(r.issues.map((i) => i.check)).toContain('MISSING');
  });
  it('2 invalid unit', () => {
    const r = validateObservation(obs({ unit: 'ppm' }), variable('DO'), sources[0], now);
    expect(r.issues.map((i) => i.check)).toContain('UNIT');
  });
  it('3 invalid range — only unit-implied physical bounds', () => {
    const r = validateObservation(obs({ value: -1 }), variable('DO'), sources[0], now);
    expect(r.issues.map((i) => i.check)).toContain('RANGE');
    // no invented biological upper bound
    expect(validateObservation(obs({ value: 40 }), variable('DO'), sources[0], now).valid).toBe(true);
  });
  it('unit conversion t → kg is applied for the range check', () => {
    expect(validateObservation(obs({ variableCode: 'BIOMASS', value: 2.5, unit: 't' }), variable('BIOMASS'), sources[0], now).valid).toBe(true);
  });
  it('4 future and stale timestamps', () => {
    expect(validateObservation(obs({ observedAt: '2026-12-02T00:00:00Z' }), variable('DO'), sources[0], now).issues[0]!.check).toBe('TIMESTAMP');
    const stale = validateObservation(obs({ observedAt: '2026-11-30T00:00:00Z' }), variable('DO'), sources[0], now, { maxAgeHours: 12 });
    expect(stale.issues[0]!.check).toBe('TIMESTAMP');
  });
  it('5 invalid source', () => {
    const r = validateObservation(obs({ sourceId: 'BAD' }), variable('DO'), sources[1], now);
    expect(r.issues.map((i) => i.check)).toContain('SOURCE_QUALITY');
  });
  it('6 cross-variable: mortality cannot exceed fish count', () => {
    const all = [obs({ variableCode: 'FISH_COUNT', value: 10, unit: 'count' }), obs({ variableCode: 'MORTALITY_COUNT', value: 12, unit: 'count' })];
    const r = validateWithContext(all[1]!, { observations: all, variables: VARIABLES, sources, now, cageId: 'C1' });
    expect(r.issues.map((i) => i.check)).toContain('CROSS_VARIABLE');
  });
});

describe('DERIVED provenance (TR-16)', () => {
  it('DERIVED keeps its label and carries ESTIMATED uncertainty from its chain', () => {
    const feed = obs({ variableCode: 'FEED_SUPPLIED', unit: 'kg', value: 100 });
    const gain = obs({ variableCode: 'BIOMASS_GAIN', unit: 'kg', value: 80, dataStatus: 'ESTIMATED' });
    const fcr = obs({ variableCode: 'FCR', unit: 'ratio', value: 1.25, dataStatus: 'DERIVED', derivation: { methodReference: 'FCR', sourceObservationIds: [feed.id, gain.id], calculatedAt: now.toISOString(), note: null } });
    const byId = new Map([feed, gain, fcr].map((o) => [o.id, o]));
    const chain = chainUncertainty(fcr, byId);
    expect(fcr.dataStatus).toBe('DERIVED');
    expect(chain.uncertainStatuses).toEqual(['ESTIMATED']);
    expect(chain.broken).toBe(false);
  });
  it('a broken source chain is a cross-variable failure', () => {
    const fcr = obs({ variableCode: 'FCR', unit: 'ratio', value: 1.2, dataStatus: 'DERIVED', derivation: { methodReference: 'FCR', sourceObservationIds: ['missing'], calculatedAt: now.toISOString(), note: null } });
    const r = validateWithContext(fcr, { observations: [fcr], variables: VARIABLES, sources, now, cageId: 'C1' });
    expect(r.issues.some((i) => i.check === 'CROSS_VARIABLE')).toBe(true);
  });
});

describe('Critical-item policy (V-9…V-16)', () => {
  const ctx = (observations: Observation[]) => ({ observations, variables: VARIABLES, sources, now, cageId: 'C1' });
  it('missing critical value → failure (HOLD)', () => {
    const r = evaluateCriticalItems([{ variableCode: 'DO', feeds: 'CONSTRAINT', acceptedStatuses: ['MEASURED'], methodReference: null, approvalReference: null, maxAgeHours: null }], ctx([]));
    expect(r.failures[0]!.variableCode).toBe('DO');
  });
  it('undeclared ESTIMATED critical value → failure', () => {
    const r = evaluateCriticalItems(
      [{ variableCode: 'BIOMASS', feeds: 'PREFERENCE', acceptedStatuses: ['MEASURED'], methodReference: null, approvalReference: null, maxAgeHours: null }],
      ctx([obs({ variableCode: 'BIOMASS', unit: 'kg', value: 1000, dataStatus: 'ESTIMATED' })]),
    );
    expect(r.failures[0]!.reasons.join(' ')).toContain('TR-16');
  });
  it('declared and approved ESTIMATED preference input → accepted, acknowledgement required', () => {
    const r = evaluateCriticalItems(
      [{ variableCode: 'BIOMASS', feeds: 'PREFERENCE', acceptedStatuses: ['MEASURED', 'ESTIMATED'], methodReference: 'count×weight', approvalReference: 'RC-9', maxAgeHours: null }],
      ctx([obs({ variableCode: 'BIOMASS', unit: 'kg', value: 1000, dataStatus: 'ESTIMATED' })]),
    );
    expect(r.failures).toEqual([]);
    expect(r.acceptedNonMeasured[0]!.dataStatus).toBe('ESTIMATED');
    expect(r.requiresUncertaintyAcknowledgement).toBe(true);
  });
  it('context-only accepted input needs no acknowledgement', () => {
    const r = evaluateCriticalItems(
      [{ variableCode: 'WATER_TEMP', feeds: 'CONTEXT', acceptedStatuses: ['MEASURED', 'PROXY'], methodReference: 'm', approvalReference: 'RC-1', maxAgeHours: null }],
      ctx([obs({ variableCode: 'WATER_TEMP', unit: '°C', value: 18, dataStatus: 'PROXY' })]),
    );
    expect(r.requiresUncertaintyAcknowledgement).toBe(false);
  });
  it('latest observation: cage-specific beats farm-level; superseded values are ignored', () => {
    const a = obs({ cageId: null, value: 5, observedAt: '2026-12-01T10:00:00Z' });
    const b = obs({ value: 6, observedAt: '2026-12-01T09:00:00Z' });
    const c = obs({ value: 6.5, observedAt: '2026-12-01T09:00:00Z', supersedesId: b.id });
    expect(latestByVariable([a, b, c], 'C1').get('DO')!.id).toBe(c.id);
  });
});
