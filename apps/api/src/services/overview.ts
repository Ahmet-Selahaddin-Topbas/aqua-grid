/**
 * Overview aggregates for the panel's first screen. Every number here is computed from persisted records:
 * decisions and their state events, rule changes, observations, governance records and the audit chain.
 */
import { DECISION_TYPES, checklistOpenItems, resolveProfile, type EngineResult } from '@aqua-grid/domain';
import { latestByVariable, validateWithContext } from '@aqua-grid/validation';
import type { Repo } from '../db/repo.ts';
import type { DecisionService } from './decisions.ts';
import { notFound } from './errors.ts';
import type { GovernanceService } from './governance.ts';

const OPERATOR_STATES = ['RECOMMENDED', 'FEASIBLE_UNRANKED', 'APPROVED', 'REVISED', 'CHOSEN_WITHOUT_RANKING', 'EXECUTED'];

export interface QueueItem {
  decisionId: string;
  cageId: string | null;
  cageName: string | null;
  decisionType: string;
  status: string;
  headline: string;
  detail: string | null;
  tone: 'green' | 'blue' | 'amber' | 'neutral';
  primary: { kind: 'REVIEW' | 'CHOOSE_OR_CLOSE' | 'RESOLVE_INPUT' | 'RERUN' | 'RECORD_EXECUTION' | 'RECORD_OUTCOME'; label: string; variableCode?: string };
  isSynthetic: boolean;
}

export function overview(repo: Repo, decisions: DecisionService, governance: GovernanceService, farmId: string) {
  const farm = repo.farm(farmId);
  if (!farm) throw notFound('Farm');
  const rs = repo.latestRuleSet(farm.id, farm.defaultRuleSetLine);
  if (!rs) throw notFound('Rule set line');
  const cages = repo.cages(farm.id);
  const cageName = (id: string | null) => cages.find((c) => c.id === id)?.name.split(' — ')[0] ?? null;
  const library = decisions.library({ farmId: farm.id });

  // ---------------------------------------------------------- action queue (computed, permission checked server-side)
  const queue: QueueItem[] = [];
  for (const d of library) {
    if (!OPERATOR_STATES.includes(d.status) && !(d.status === 'HOLD' && !d.rerunBy)) continue;
    const card = decisions.card(d.id);
    const result = card.engine as EngineResult;
    const base = { decisionId: d.id, cageId: d.cageId, cageName: cageName(d.cageId), decisionType: d.decisionType, status: d.status, isSynthetic: d.isSynthetic };
    if (d.status === 'RECOMMENDED') {
      const rec = result.options.find((o) => o.optionId === result.recommendedOptionId);
      const cautions = rec?.cautions.length ?? 0;
      queue.push({
        ...base,
        headline: `Recommended: ${card.recommendation?.label ?? '—'}${cautions ? ' — AMBER caution' : ''}`,
        detail: card.acknowledgements.uncertaintyRequired ? 'Uncertainty acknowledgement required (non-measured input accepted).' : null,
        tone: 'green',
        primary: { kind: 'REVIEW', label: 'Review' },
      });
    } else if (d.status === 'FEASIBLE_UNRANKED') {
      const n = result.options.filter((o) => o.feasible).length;
      queue.push({ ...base, headline: `${n} feasible option${n === 1 ? '' : 's'} — not ranked by the system`, detail: result.rankingNote.replace(/^The system has not ranked or recommended these options\. /, ''), tone: 'blue', primary: { kind: 'CHOOSE_OR_CLOSE', label: 'Choose or close' } });
    } else if (d.status === 'HOLD') {
      const failures = card.criticalItems.failures;
      const pre = decisions.precheck(farm.id, d.decisionType as (typeof DECISION_TYPES)[number], d.cageId, d.ruleSet.split(' ')[0]);
      const resolved = pre.runnable && !pre.holdExpected;
      const first = failures[0];
      queue.push({
        ...base,
        headline: first ? `Critical input ${first.variableCode} ${first.reasons.some((r) => r.includes('MISSING')) ? 'missing' : 'not usable'} — no evaluation` : 'On HOLD — no evaluation',
        detail: resolved ? 'The missing input is now available. Re-run the decision on current data.' : (result.holdReasons[0] ?? null),
        tone: 'amber',
        primary: resolved
          ? { kind: 'RERUN', label: 'Re-run with current data' }
          : { kind: 'RESOLVE_INPUT', label: first ? `Add ${first.variableCode} reading` : 'Resolve input', variableCode: first?.variableCode },
      });
    } else if (d.status === 'EXECUTED') {
      queue.push({ ...base, headline: 'Executed — record the actual outcome', detail: null, tone: 'neutral', primary: { kind: 'RECORD_OUTCOME', label: 'Record outcome' } });
    } else {
      queue.push({ ...base, headline: `${d.status.replaceAll('_', ' ').toLowerCase()} — record execution`, detail: null, tone: 'neutral', primary: { kind: 'RECORD_EXECUTION', label: 'Record execution' } });
    }
  }

  const count = (s: string) => queue.filter((q) => q.status === s).length;
  const awaiting = queue.filter((q) => q.status !== 'HOLD');
  const parts = [
    [count('RECOMMENDED'), 'recommended'],
    [count('FEASIBLE_UNRANKED'), 'unranked'],
    [count('APPROVED') + count('REVISED') + count('CHOSEN_WITHOUT_RANKING'), 'to execute'],
    [count('EXECUTED'), 'outcome due'],
  ].filter(([n]) => (n as number) > 0).map(([n, l]) => `${n} ${l}`);
  const holds = queue.filter((q) => q.status === 'HOLD');
  const changes = governance.list(farm.id);
  const pending = changes.filter((c) => c.status === 'REQUESTED' || c.status === 'VALIDATED' || c.status === 'APPROVED');
  const chain = repo.verifyAuditChain();

  // ---------------------------------------------------------- cage observations
  const feeding = resolveProfile(repo.profileFor('FEEDING', rs));
  const thresholdVars = rs.config.thresholds.flatMap((t) => (t.subject.kind === 'OBSERVATION' ? [t.subject.variableCode] : []));
  const keyVars = [...new Set([...feeding.criticalItems.map((c) => c.variableCode), ...thresholdVars])];
  const variables = repo.variables();
  const sources = repo.dataSources();
  const now = repo.clock();
  const cageViews = cages.map((cage) => {
    const obs = repo.observations(farm.id, { cageId: cage.id });
    const latest = latestByVariable(obs, cage.id);
    const codes = keyVars.length ? keyVars : [...latest.keys()].slice(0, 4);
    return {
      id: cage.id,
      name: cage.name,
      readings: codes.map((code) => {
        const o = latest.get(code);
        const policy = feeding.criticalItems.find((c) => c.variableCode === code);
        const v = variables.find((x) => x.code === code);
        if (!o) return { variableCode: code, name: v?.name ?? code, missing: true, critical: Boolean(policy), feeds: policy?.feeds ?? null };
        const val = validateWithContext(o, { observations: obs, variables, sources, now, cageId: cage.id }, policy?.maxAgeHours ?? null);
        const t = rs.config.thresholds.find((x) => x.subject.kind === 'OBSERVATION' && x.subject.variableCode === code);
        let thresholdState: string | null = null;
        if (t && o.value !== null && val.valid && !(t.synthetic && rs.label === 'PRODUCTION')) {
          const bad = t.direction === 'HIGH_IS_BAD' ? (x: number) => o.value! >= x : (x: number) => o.value! <= x;
          thresholdState = bad(t.redAt) ? 'RED' : bad(t.amberAt) ? 'AMBER' : 'GREEN';
        }
        return {
          variableCode: code,
          name: v?.name ?? code,
          missing: false,
          critical: Boolean(policy),
          feeds: policy?.feeds ?? null,
          observationId: o.id,
          value: o.value,
          unit: o.unit,
          observedAt: o.observedAt,
          ageHours: Math.round(((now.getTime() - Date.parse(o.observedAt)) / 3_600_000) * 10) / 10,
          dataStatus: o.dataStatus,
          qualityStatus: o.qualityStatus,
          isSynthetic: o.isSynthetic,
          validation: { valid: val.valid, issues: val.issues },
          threshold: t ? { checkId: t.checkId, state: thresholdState, synthetic: t.synthetic, label: t.label } : null,
        };
      }),
    };
  });

  return {
    farm,
    environment: rs.label,
    ruleSet: { id: rs.id, line: rs.line, version: rs.version, label: rs.label },
    summary: {
      awaitingAction: { count: awaiting.length, breakdown: parts.join(' · ') || 'Nothing waiting' },
      onHold: { count: holds.length, detail: holds.map((h) => `${h.cageName ?? h.decisionId} — ${h.headline.replace(' — no evaluation', '')}`).join('; ') || 'No decision on hold' },
      pendingRuleChanges: { count: pending.length, detail: pending.length ? pending.map((c) => `${c.payload.kind} (${c.status})`).join(', ') : 'Nothing waiting for approval' },
      auditChain: { ok: chain.ok, count: chain.count, brokenAtSeq: chain.brokenAtSeq },
    },
    queue,
    cages: cageViews,
    decisionTypes: DECISION_TYPES.map((code) => {
      const p = resolveProfile(repo.profileFor(code, rs));
      return { code, title: p.title, maturity: p.maturity, maturityReasons: p.maturityReasons, profileSource: p.profileSource, openItems: checklistOpenItems(p.checklist) };
    }),
    recentDecisions: library.slice(0, 8).map((d) => ({ ...d, cageName: cageName(d.cageId) })),
    readiness: governance.productionReadiness(farm.id),
  };
}
