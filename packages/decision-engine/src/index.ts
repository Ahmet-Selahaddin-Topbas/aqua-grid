/**
 * Deterministic decision engine (Architecture v0.3.3 §5, TR-2, TR-7, TR-9, TR-14).
 *
 * A pure function of (validated inputs, module results, decision-type profile, rule-set version).
 * No clock, no randomness, no I/O, no AI, no Decision Library history.
 */
import type {
  CheckResult,
  Completeness,
  ConstraintModuleResult,
  ConstraintState,
  EngineInput,
  EngineResult,
  EnvironmentSummary,
  ModuleCode,
  ModuleResult,
  ModuleRole,
  OptionAssessment,
  OptionVerdict,
  PreferenceModuleResult,
  ResolvedProfile,
  RuleFired,
} from '@aqua-grid/domain';
import { LABELS } from '@aqua-grid/domain';

export class DecisionTypeNotRunnableError extends Error {
  constructor(public readonly reasons: string[]) {
    super(`Decision type is DESIGNED and cannot run (R0): ${reasons.join('; ')}`);
    this.name = 'DecisionTypeNotRunnableError';
  }
}

const STATE_ORDER: Record<ConstraintState, number> = { GREEN: 0, AMBER: 1, RED: 2 };

export function worstState(states: ConstraintState[]): ConstraintState | null {
  if (states.length === 0) return null;
  return states.reduce((a, b) => (STATE_ORDER[b] > STATE_ORDER[a] ? b : a));
}

/** TR-7: evaluated-check state and assessment completeness are kept separate. */
export function summarizeConstraint(result: ModuleResult | undefined): EnvironmentSummary {
  if (!result || result.kind !== 'CONSTRAINT_CHECKS') {
    return { state: null, completeness: 'NONE', unavailableChecks: ['(module produced no checks)'], display: 'NOT ASSESSED · NONE' };
  }
  const evaluated = result.checks.filter((c) => c.status === 'EVALUATED' && c.state !== null);
  const unavailable = result.checks.filter((c) => c.status === 'UNAVAILABLE').map((c) => c.label);
  const state = worstState(evaluated.map((c) => c.state as ConstraintState));
  let completeness: Completeness;
  if (evaluated.length === 0) completeness = 'NONE';
  else if (unavailable.length > 0) completeness = 'PARTIAL';
  else completeness = 'COMPLETE';
  const display =
    state === null
      ? `NOT ASSESSED · NONE${unavailable.length ? ` — ${unavailable.join(', ')} not assessed` : ''}`
      : completeness === 'COMPLETE'
        ? `${state} · COMPLETE`
        : `${state} · PARTIAL — ${unavailable.join(', ')} not assessed`;
  return { state, completeness, unavailableChecks: unavailable, display };
}

function role(profile: ResolvedProfile, module: ModuleCode): ModuleRole | undefined {
  return profile.moduleRoles.find((r) => r.module === module);
}

export interface FeasibilityAssessment {
  feasible: boolean;
  blockingChecks: CheckResult[];
  cautions: CheckResult[];
  summaries: Partial<Record<ModuleCode, EnvironmentSummary>>;
  /** Set when a constraint module cannot be assessed at all (R6e) — the option cannot be judged feasible. */
  notAssessable: string[];
}

/** R3–R6 for one option. Exported so human revisions can be re-validated (H2, H3, H5). */
export function assessOptionFeasibility(profile: ResolvedProfile, assessment: OptionAssessment): FeasibilityAssessment {
  const blocking: CheckResult[] = [];
  const cautions: CheckResult[] = [];
  const summaries: Partial<Record<ModuleCode, EnvironmentSummary>> = {};
  const notAssessable: string[] = [];
  for (const r of profile.moduleRoles.filter((x) => x.effect === 'CONSTRAINT')) {
    const result = assessment.modules[r.module];
    if (result?.kind === 'INFORMATIONAL') continue; // R7: informational results have no decision effect
    const summary = summarizeConstraint(result);
    summaries[r.module] = summary;
    if (summary.completeness === 'NONE') {
      notAssessable.push(r.module);
      continue;
    }
    const checks = (result as ConstraintModuleResult).checks.filter((c) => c.status === 'EVALUATED');
    blocking.push(...checks.filter((c) => c.state === 'RED'));
    cautions.push(...checks.filter((c) => c.state === 'AMBER'));
  }
  return {
    feasible: blocking.length === 0 && notAssessable.length === 0,
    blockingChecks: blocking,
    cautions,
    summaries,
    notAssessable,
  };
}

function isUsablePreference(r: ModuleResult | undefined): r is PreferenceModuleResult & { rawValue: number } {
  return (
    r !== undefined &&
    r.kind === 'PREFERENCE_VALUE' &&
    r.status === 'OK' &&
    r.methodApproved &&
    r.rawValue !== null &&
    Number.isFinite(r.rawValue) &&
    r.direction !== null
  );
}

/** Min–max normalisation of a preference value to 0–100 across feasible options [T]. Equal values all score 100. */
export function normalize(values: number[], direction: 'HIGHER_IS_BETTER' | 'LOWER_IS_BETTER'): number[] {
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (max === min) return values.map(() => 100);
  return values.map((v) => {
    const s = direction === 'HIGHER_IS_BETTER' ? ((v - min) / (max - min)) * 100 : ((max - v) / (max - min)) * 100;
    return Math.round(s * 1e6) / 1e6;
  });
}

export function evaluate(input: EngineInput): EngineResult {
  const { profile } = input;
  const fired: RuleFired[] = [];
  const base = {
    decisionType: profile.code,
    maturity: profile.maturity,
    ruleSetVersion: input.ruleSet.version,
    ruleSetLabel: input.ruleSet.label,
    ruleSetLine: input.ruleSet.line,
    rankingSet: [] as ModuleCode[],
    weightsUsed: null,
    recommendedOptionId: null,
  };

  // R0 — DESIGNED types never run.
  if (profile.maturity === 'DESIGNED') throw new DecisionTypeNotRunnableError(profile.maturityReasons);

  // R2 / R2a — note modules without decision effect.
  for (const r of profile.moduleRoles) {
    if (r.effect === 'NOT_APPLICABLE') fired.push({ rule: 'R2', detail: `${r.module} is NOT_APPLICABLE — not run.` });
    if (r.effect === 'CONTEXT' || r.effect === 'OPEN') {
      fired.push({ rule: 'R2a', detail: `${r.module} effect ${r.effect} — shown only, no effect on feasibility or ranking.` });
    }
  }

  const verdictFor = (a: OptionAssessment, f: FeasibilityAssessment): OptionVerdict => ({
    optionId: a.option.optionId,
    label: a.option.label,
    feasible: f.feasible,
    blockingChecks: f.blockingChecks,
    cautions: f.cautions,
    constraintSummaries: f.summaries,
    scores: {},
    combinedScore: null,
    rank: null,
  });

  // R0a — ASSESSMENT_ONLY: modules ran; store and show, no ranking or recommendation.
  if (profile.maturity === 'ASSESSMENT_ONLY') {
    fired.push({ rule: 'R0a', detail: 'ASSESSMENT_ONLY — results stored and shown; no ranking, recommendation or approve/revise/reject.' });
    const holdReasons = input.criticalItems.failures.map((f) => `${f.variableCode}: ${f.reasons.join(' ')}`);
    return {
      ...base,
      outcome: 'ASSESSMENT_RECORDED',
      holdReasons,
      options: input.options.map((a) => verdictFor(a, assessOptionFeasibility(profile, a))),
      rankingNote: 'Assessment only — no ranking.',
      rulesFired: fired,
    };
  }

  // R1 — critical data.
  if (input.criticalItems.failures.length > 0) {
    const holdReasons = input.criticalItems.failures.map((f) => `${f.variableCode}: ${f.reasons.join(' ')}`);
    fired.push({ rule: 'R1', detail: `HOLD / INSUFFICIENT DATA — ${input.criticalItems.failures.length} critical item(s) failed.` });
    return { ...base, outcome: 'HOLD', holdReasons, options: [], rankingNote: 'Not evaluated (HOLD).', rulesFired: fired };
  }

  const envRole = role(profile, 'ENVIRONMENT');
  const envIsConstraint = envRole?.effect === 'CONSTRAINT';

  // R6a / R6b — capacity status is reported, never invented.
  if (!input.capacity.verified) {
    fired.push({ rule: 'R6a', detail: `No verified carrying capacity — Headroom not computed (${input.capacity.reason}).` });
  }
  // R6c — capacity-critical (or OPEN) decision without verified capacity.
  if (envIsConstraint && !input.capacity.verified && profile.capacityDependency !== 'NOT_CRITICAL' && profile.capacityDependency !== 'NOT_APPLICABLE') {
    fired.push({
      rule: 'R6c',
      detail: `Capacity dependency is ${profile.capacityDependency}${profile.capacityDependency === 'OPEN' ? ' (treated as CRITICAL)' : ''}.`,
    });
    return {
      ...base,
      outcome: 'HOLD',
      holdReasons: ['Verified carrying capacity required for this decision (R6c).'],
      options: input.options.map((a) => verdictFor(a, assessOptionFeasibility(profile, a))),
      rankingNote: 'Not evaluated (HOLD).',
      rulesFired: fired,
    };
  }
  if (!envIsConstraint && !input.capacity.verified) {
    fired.push({ rule: 'R6f', detail: 'Environment is not a constraint for this type — capacity status has no feasibility effect.' });
  }

  // R3 — constraints first, for every option.
  fired.push({ rule: 'R3', detail: 'Constraint modules evaluated for every option before any preference.' });
  const assessed = input.options.map((a) => ({ a, f: assessOptionFeasibility(profile, a) }));

  // R6e — a constraint module that cannot be assessed at all → HOLD.
  const notAssessable = [...new Set(assessed.flatMap((x) => x.f.notAssessable))];
  if (notAssessable.length > 0) {
    fired.push({ rule: 'R6e', detail: `No applicable check could be evaluated for: ${notAssessable.join(', ')}.` });
    return {
      ...base,
      outcome: 'HOLD',
      holdReasons: notAssessable.map((m) => `${m} admissibility cannot be assessed: no applicable check could be evaluated (R6e).`),
      options: assessed.map(({ a, f }) => verdictFor(a, f)),
      rankingNote: 'Not evaluated (HOLD).',
      rulesFired: fired,
    };
  }

  const verdicts = assessed.map(({ a, f }) => verdictFor(a, f));
  for (const v of verdicts) {
    const env = v.constraintSummaries.ENVIRONMENT;
    if (env?.completeness === 'PARTIAL') {
      fired.push({ rule: 'R6d', detail: `${v.label}: ${env.display}.` });
    }
    if (!v.feasible) fired.push({ rule: 'R4', detail: `${v.label}: NOT FEASIBLE — ${v.blockingChecks.map((c) => c.label).join(', ')} RED.` });
    else if (v.cautions.length > 0) fired.push({ rule: 'R5', detail: `${v.label}: feasible with caution — ${v.cautions.map((c) => c.label).join(', ')} AMBER.` });
    else fired.push({ rule: 'R6', detail: `${v.label}: all evaluated constraint checks GREEN.` });
  }
  for (const a of input.options) {
    for (const r of Object.values(a.modules)) {
      if (r?.kind === 'INFORMATIONAL' && r.status === 'INFORMATIONAL') {
        fired.push({ rule: 'R7', detail: `${a.option.label}: ${r.module} informational only — ${r.summary}` });
      }
    }
  }

  const feasible = assessed.filter((x) => x.f.feasible);
  // R8 — nothing feasible.
  if (feasible.length === 0) {
    fired.push({ rule: 'R8', detail: 'No option remains feasible.' });
    return { ...base, outcome: 'NO_FEASIBLE_OPTION', holdReasons: [], options: verdicts, rankingNote: 'No feasible option — nothing ranked.', rulesFired: fired };
  }

  // R9 — ranking set: PREFERENCE + implemented + approved methodology, for every feasible option.
  const preferenceModules = profile.moduleRoles.filter((r) => r.effect === 'PREFERENCE').map((r) => r.module);
  const rankingSet = preferenceModules.filter((m) => feasible.every((x) => isUsablePreference(x.a.modules[m])));
  const excluded = preferenceModules.filter((m) => !rankingSet.includes(m));
  fired.push({
    rule: 'R9',
    detail: `Ranking set: [${rankingSet.join(', ') || 'empty'}]${excluded.length ? `; excluded (no implemented, approved methodology): ${excluded.join(', ')}` : ''}.`,
  });

  const primary = profile.moduleRoles.find((r) => r.priority === 'PRIMARY');
  const primaryMissing = primary?.effect === 'PREFERENCE' && !rankingSet.includes(primary.module);
  // R10 — no ranking possible.
  if (rankingSet.length === 0 || primaryMissing) {
    const why =
      rankingSet.length === 0
        ? 'No preference module has an implemented, approved methodology.'
        : `PRIMARY module ${primary?.module} has no approved methodology; a supporting module alone may not rank this decision.`;
    fired.push({ rule: 'R10', detail: `FEASIBLE_UNRANKED — ${why}` });
    return {
      ...base,
      outcome: 'FEASIBLE_UNRANKED',
      holdReasons: [],
      options: verdicts,
      rankingSet,
      rankingNote: `The system has not ranked or recommended these options. ${why}`,
      rulesFired: fired,
    };
  }

  // Scores per module (normalised across feasible options).
  const feasibleIds = feasible.map((x) => x.a.option.optionId);
  const scoreByOption = new Map<string, Partial<Record<ModuleCode, number>>>();
  for (const m of rankingSet) {
    const prefs = feasible.map((x) => x.a.modules[m] as PreferenceModuleResult & { rawValue: number });
    const direction = prefs[0]!.direction!;
    const scores = normalize(prefs.map((p) => p.rawValue), direction);
    feasibleIds.forEach((id, i) => {
      const cur = scoreByOption.get(id) ?? {};
      cur[m] = scores[i]!;
      scoreByOption.set(id, cur);
    });
  }

  let weightsUsed: Partial<Record<ModuleCode, number>> | null = null;
  let rankingNote: string;
  const combined = new Map<string, number>();
  if (rankingSet.length === 1) {
    const m = rankingSet[0]!;
    fired.push({ rule: 'R11', detail: `Single preference module ${m} — ranked alone, no weights applied.` });
    rankingNote = `Ranked by ${m} alone (single preference module; no weights).`;
    if (feasible.some((x) => (x.a.modules[m] as PreferenceModuleResult | undefined)?.synthetic)) rankingNote += ` ${LABELS.syntheticMethod}.`;
    feasibleIds.forEach((id) => combined.set(id, scoreByOption.get(id)![m]!));
  } else {
    const w = input.ruleSet.weights;
    const valid = w !== null && rankingSet.every((m) => typeof w[m] === 'number' && Number.isFinite(w[m]) && (w[m] as number) >= 0);
    const sum = valid ? rankingSet.reduce((s, m) => s + (w![m] as number), 0) : 0;
    if (!valid || sum <= 0) {
      const why = 'Two preference modules are eligible but the rule set has no governed weights for them.';
      fired.push({ rule: 'R10', detail: `FEASIBLE_UNRANKED — ${why}` });
      return { ...base, outcome: 'FEASIBLE_UNRANKED', holdReasons: [], options: verdicts, rankingSet, rankingNote: `The system has not ranked or recommended these options. ${why}`, rulesFired: fired };
    }
    weightsUsed = Object.fromEntries(rankingSet.map((m) => [m, w![m] as number]));
    fired.push({ rule: 'R12', detail: `Weighted sum with rule-set ${input.ruleSet.label} weights ${JSON.stringify(weightsUsed)}.` });
    rankingNote = `Weighted sum of ${rankingSet.join(' + ')} using ${input.ruleSet.label} rule-set weights ${JSON.stringify(weightsUsed)}.`;
    if (rankingSet.some((m) => feasible.some((x) => (x.a.modules[m] as PreferenceModuleResult | undefined)?.synthetic))) rankingNote += ` ${LABELS.syntheticMethod}.`;
    feasibleIds.forEach((id) => {
      const s = scoreByOption.get(id)!;
      const total = rankingSet.reduce((acc, m) => acc + (s[m] as number) * (w![m] as number), 0) / sum;
      combined.set(id, Math.round(total * 1e6) / 1e6);
    });
  }

  // R13 (TR-14) — no AMBER penalty. R14 — tie-break: score desc → fewer cautions → stable option order.
  fired.push({ rule: 'R13', detail: 'AMBER carries no numerical penalty (TR-14).' });
  const order = new Map(input.options.map((a, i) => [a.option.optionId, i]));
  const ranked = [...feasibleIds].sort((a, b) => {
    const d = (combined.get(b) as number) - (combined.get(a) as number);
    if (d !== 0) return d;
    const ca = verdicts.find((v) => v.optionId === a)!.cautions.length;
    const cb = verdicts.find((v) => v.optionId === b)!.cautions.length;
    if (ca !== cb) return ca - cb;
    return (order.get(a) as number) - (order.get(b) as number);
  });
  if (ranked.length > 1 && combined.get(ranked[0]!) === combined.get(ranked[1]!)) {
    fired.push({ rule: 'R14', detail: 'Tie on score — broken by fewer cautions, then option order.' });
  }
  const finalVerdicts = verdicts.map((v) => {
    if (!v.feasible) return v;
    return { ...v, scores: scoreByOption.get(v.optionId) ?? {}, combinedScore: combined.get(v.optionId) ?? null, rank: ranked.indexOf(v.optionId) + 1 };
  });
  const top = ranked[0]!;
  fired.push({ rule: 'R15', detail: `RECOMMEND ${finalVerdicts.find((v) => v.optionId === top)!.label}.` });

  return {
    ...base,
    outcome: 'RECOMMEND',
    holdReasons: [],
    options: finalVerdicts,
    rankingSet,
    weightsUsed,
    rankingNote,
    recommendedOptionId: top,
    rulesFired: fired,
  };
}

/** Deterministic template explanation built only from the stored engine result (X-1, X-2). */
export function explain(result: EngineResult): string {
  const lines: string[] = [];
  lines.push(`Decision type ${result.decisionType} (${result.maturity}), rule set ${result.ruleSetLine} v${result.ruleSetVersion} [${result.ruleSetLabel}].`);
  switch (result.outcome) {
    case 'HOLD':
      lines.push(`HOLD / INSUFFICIENT DATA. ${result.holdReasons.join(' ')}`);
      break;
    case 'NO_FEASIBLE_OPTION':
      lines.push('No option is feasible: every option has at least one RED constraint check. No preference score can change this.');
      break;
    case 'FEASIBLE_UNRANKED':
      lines.push(result.rankingNote);
      break;
    case 'ASSESSMENT_RECORDED':
      lines.push('Assessment recorded. This decision type is ASSESSMENT_ONLY: nothing is recommended and no approval is possible.');
      break;
    case 'RECOMMEND': {
      const rec = result.options.find((o) => o.optionId === result.recommendedOptionId);
      lines.push(`Recommended: ${rec?.label}. ${result.rankingNote}`);
      if (rec && rec.cautions.length) lines.push(`Caution (AMBER): ${rec.cautions.map((c) => `${c.label} — ${c.reason.replace(/\.+$/, '')}`).join('; ')}.`);
      break;
    }
  }
  for (const o of result.options) {
    const env = o.constraintSummaries.ENVIRONMENT;
    const parts = [o.feasible ? 'feasible' : 'not feasible'];
    if (env) parts.push(`Environment ${env.display}`);
    if (o.blockingChecks.length) parts.push(`RED: ${o.blockingChecks.map((c) => c.label).join(', ')}`);
    lines.push(`• ${o.label}: ${parts.join('; ')}.`);
  }
  lines.push('This explanation is generated from the recorded engine trace; it cannot change any score, state or recommendation.');
  return lines.join('\n');
}
