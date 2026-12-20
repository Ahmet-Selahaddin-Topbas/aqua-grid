import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { DecisionTypeNotRunnableError, evaluate, explain, normalize, summarizeConstraint } from '../src/index.ts';
import { input, option, profile, ROLES_FEEDING } from './fixtures.ts';

const ruleIds = (r: ReturnType<typeof evaluate>) => r.rulesFired.map((f) => f.rule);

describe('R0 / R0a maturity', () => {
  it('R0: a DESIGNED type never runs', () => {
    expect(() => evaluate(input([option('A', ['GREEN'], 1)], { profile: profile({ maturity: 'DESIGNED' }) }))).toThrow(DecisionTypeNotRunnableError);
  });
  it('R0a: ASSESSMENT_ONLY records an assessment with no ranking or recommendation', () => {
    const r = evaluate(input([option('A', ['GREEN'], 1)], { profile: profile({ maturity: 'ASSESSMENT_ONLY' }) }));
    expect(r.outcome).toBe('ASSESSMENT_RECORDED');
    expect(r.recommendedOptionId).toBeNull();
    expect(r.rankingSet).toEqual([]);
    expect(ruleIds(r)).toContain('R0a');
  });
});

describe('R1 HOLD on critical data', () => {
  it('fails critical item → HOLD, failing items listed, nothing evaluated', () => {
    const r = evaluate(
      input([option('A', ['GREEN'], 1)], {
        criticalItems: { failures: [{ variableCode: 'DO', reasons: ['No observation available (MISSING).'] }], acceptedNonMeasured: [], usedObservationIds: [], requiresUncertaintyAcknowledgement: false },
      }),
    );
    expect(r.outcome).toBe('HOLD');
    expect(r.holdReasons[0]).toContain('DO');
    expect(r.options).toEqual([]);
    expect(ruleIds(r)).toContain('R1');
  });
});

describe('Capacity rules R6a–R6f', () => {
  it('R6c: Environment constraint + CRITICAL capacity + no verified capacity → HOLD', () => {
    const r = evaluate(input([option('A', ['GREEN'], 1)], { profile: profile({ capacityDependency: 'CRITICAL' }) }));
    expect(r.outcome).toBe('HOLD');
    expect(ruleIds(r)).toEqual(expect.arrayContaining(['R6a', 'R6c']));
  });
  it('R6c: OPEN capacity dependency behaves as CRITICAL', () => {
    const r = evaluate(input([option('A', ['GREEN'], 1)], { profile: profile({ capacityDependency: 'OPEN' }) }));
    expect(r.outcome).toBe('HOLD');
    expect(r.holdReasons[0]).toContain('R6c');
  });
  it('R6d: NOT_CRITICAL + other checks GREEN → proceeds with GREEN · PARTIAL, never a bare GREEN', () => {
    const r = evaluate(input([option('A', ['GREEN'], 1)]));
    expect(r.outcome).toBe('RECOMMEND');
    const env = r.options[0]!.constraintSummaries.ENVIRONMENT!;
    expect(env.state).toBe('GREEN');
    expect(env.completeness).toBe('PARTIAL');
    expect(env.display).toBe('GREEN · PARTIAL — CARRYING_CAPACITY not assessed');
    expect(env.unavailableChecks).toEqual(['CARRYING_CAPACITY']);
    expect(ruleIds(r)).toContain('R6d');
  });
  it('R6e: Environment constraint with no evaluable check → HOLD', () => {
    const r = evaluate(input([option('A', [null], 1)]));
    expect(r.outcome).toBe('HOLD');
    expect(ruleIds(r)).toContain('R6e');
  });
  it('R6f: Environment not a constraint → capacity has no feasibility effect', () => {
    const roles = ROLES_FEEDING.map((x) => (x.module === 'ENVIRONMENT' ? { ...x, effect: 'CONTEXT' as const } : x));
    const r = evaluate(input([option('A', [null], 1)], { profile: profile({ moduleRoles: roles, capacityDependency: 'CRITICAL' }) }));
    expect(r.outcome).toBe('RECOMMEND');
    expect(ruleIds(r)).toContain('R6f');
  });
  it('complete assessment shows a bare state only with COMPLETE', () => {
    const none = summarizeConstraint({ kind: 'CONSTRAINT_CHECKS', module: 'ENVIRONMENT', status: 'UNAVAILABLE', checks: [], notes: [] });
    expect(none.completeness).toBe('NONE');
    const base = option('A', ['AMBER'], 1);
    const complete = {
      ...base,
      modules: {
        ...base.modules,
        ENVIRONMENT: {
          kind: 'CONSTRAINT_CHECKS' as const,
          module: 'ENVIRONMENT' as const,
          status: 'OK' as const,
          checks: [{ checkId: 'X', label: 'X', module: 'ENVIRONMENT' as const, status: 'EVALUATED' as const, state: 'AMBER' as const, value: 1, unit: 'u', reason: '', source: 's', synthetic: true }],
          notes: [],
        },
      },
    };
    const full = evaluate(input([complete]));
    expect(full.options[0]!.constraintSummaries.ENVIRONMENT!.display).toBe('AMBER · COMPLETE');
  });
});

describe('Feasibility R3–R8', () => {
  it('R4: RED removes an option even with the best preference score', () => {
    const r = evaluate(input([option('RED', ['RED'], 1000), option('OK', ['GREEN'], 1)]));
    expect(r.outcome).toBe('RECOMMEND');
    expect(r.recommendedOptionId).toBe('OK');
    expect(r.options.find((o) => o.optionId === 'RED')!.feasible).toBe(false);
  });
  it('R5: AMBER stays feasible with a caution', () => {
    const r = evaluate(input([option('AMB', ['AMBER'], 5)]));
    expect(r.outcome).toBe('RECOMMEND');
    expect(r.options[0]!.cautions).toHaveLength(1);
  });
  it('R8: all options RED → NO_FEASIBLE_OPTION', () => {
    const r = evaluate(input([option('A', ['RED'], 9), option('B', ['RED'], 8)]));
    expect(r.outcome).toBe('NO_FEASIBLE_OPTION');
    expect(r.recommendedOptionId).toBeNull();
  });
});

describe('Ranking R9–R15 (TR-9, TR-14)', () => {
  it('R10: PRIMARY Production unavailable → FEASIBLE_UNRANKED even though Economy qualifies', () => {
    const r = evaluate(input([option('A', ['GREEN'], null, 10), option('B', ['GREEN'], null, 5)]));
    expect(r.outcome).toBe('FEASIBLE_UNRANKED');
    expect(r.recommendedOptionId).toBeNull();
    expect(r.rankingNote).toContain('has not ranked or recommended');
  });
  it('R10: unapproved methodology never enters the ranking set', () => {
    const r = evaluate(input([option('A', ['GREEN'], 3, null, { productionApproved: false })]));
    expect(r.outcome).toBe('FEASIBLE_UNRANKED');
    expect(r.rankingSet).toEqual([]);
  });
  it('R11: one eligible module ranks alone, no weights', () => {
    const r = evaluate(input([option('A', ['GREEN'], 2), option('B', ['GREEN'], 7)]));
    expect(r.rankingSet).toEqual(['PRODUCTION']);
    expect(r.weightsUsed).toBeNull();
    expect(r.recommendedOptionId).toBe('B');
    expect(ruleIds(r)).toContain('R11');
  });
  it('R12: two eligible modules without governed weights → FEASIBLE_UNRANKED (no invented default)', () => {
    const r = evaluate(input([option('A', ['GREEN'], 2, 10), option('B', ['GREEN'], 7, 20)]));
    expect(r.outcome).toBe('FEASIBLE_UNRANKED');
  });
  it('R12: two eligible modules with TEST weights → weighted sum', () => {
    const r = evaluate(
      input([option('A', ['GREEN'], 2, 10), option('B', ['GREEN'], 7, 20)], {
        ruleSet: { version: 3, label: 'TEST', line: 'T', weights: { PRODUCTION: 50, ECONOMY: 50 } },
      }),
    );
    expect(r.outcome).toBe('RECOMMEND');
    expect(r.weightsUsed).toEqual({ PRODUCTION: 50, ECONOMY: 50 });
    // A: prod 0, econ 100 (lower cost better) → 50; B: prod 100, econ 0 → 50 → tie → option order
    expect(r.options.find((o) => o.optionId === 'A')!.combinedScore).toBe(50);
    expect(r.recommendedOptionId).toBe('A');
  });
  it('R13/R14 (TR-14): no AMBER penalty — higher-scoring AMBER ranks first', () => {
    const r = evaluate(input([option('G', ['GREEN'], 1), option('A', ['AMBER'], 9)]));
    expect(r.recommendedOptionId).toBe('A');
  });
  it('R14 (TR-14): equal scores → GREEN (fewer cautions) first', () => {
    const r = evaluate(input([option('A', ['AMBER'], 5), option('G', ['GREEN'], 5)]));
    expect(r.recommendedOptionId).toBe('G');
    expect(ruleIds(r)).toContain('R14');
  });
  it('normalisation: equal values all score 100; direction respected', () => {
    expect(normalize([3, 3], 'HIGHER_IS_BETTER')).toEqual([100, 100]);
    expect(normalize([1, 3], 'LOWER_IS_BETTER')).toEqual([100, 0]);
  });
});

describe('Determinism and RED safety', () => {
  it('same inputs and rule-set version → identical result', () => {
    const i = input([option('A', ['GREEN'], 2), option('B', ['AMBER'], 9), option('C', ['RED'], 99)]);
    expect(evaluate(i)).toEqual(evaluate(structuredClone(i)));
  });
  it('property: a RED option is never feasible or recommended at any score or weight', () => {
    fc.assert(
      fc.property(
        fc.array(fc.record({ red: fc.boolean(), amber: fc.boolean(), p: fc.double({ min: -1e6, max: 1e6, noNaN: true }), e: fc.double({ min: -1e6, max: 1e6, noNaN: true }) }), { minLength: 1, maxLength: 8 }),
        fc.double({ min: 0, max: 1000, noNaN: true }),
        fc.double({ min: 0, max: 1000, noNaN: true }),
        (opts, wp, we) => {
          const options = opts.map((o, i) => option(`O${i}`, [o.red ? 'RED' : o.amber ? 'AMBER' : 'GREEN'], o.p, o.e));
          const r = evaluate(input(options, { ruleSet: { version: 1, label: 'TEST', line: 'T', weights: { PRODUCTION: wp, ECONOMY: we } } }));
          for (const [i, o] of opts.entries()) {
            const v = r.options.find((x) => x.optionId === `O${i}`)!;
            if (o.red) {
              expect(v.feasible).toBe(false);
              expect(r.recommendedOptionId).not.toBe(`O${i}`);
            }
          }
        },
      ),
      { numRuns: 300 },
    );
  });
});

describe('Explanation (template, from trace only)', () => {
  it('describes FEASIBLE_UNRANKED without claiming a recommendation', () => {
    const r = evaluate(input([option('A', ['GREEN'], null)]));
    const text = explain(r);
    expect(text).toContain('has not ranked or recommended');
    expect(text).not.toContain('Recommended:');
  });
});
