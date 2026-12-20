/**
 * Monthly Farm Performance report. Categories stay separate: what the system recommended, what humans chose
 * without a ranking, and what was done outside the system are never pooled. No combined score is produced.
 */
import { computeFcr, FormulaError } from '@aqua-grid/modules';
import { currentObservations } from '@aqua-grid/validation';
import type { Repo } from '../db/repo.ts';
import { HttpError, notFound } from './errors.ts';

export function monthlyReport(repo: Repo, farmId: string, month: string) {
  const farm = repo.farm(farmId);
  if (!farm) throw notFound('Farm');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new HttpError(400, 'BAD_MONTH', 'month must be YYYY-MM');
  const [y, m] = month.split('-').map(Number) as [number, number];
  const from = new Date(Date.UTC(y, m - 1, 1)).toISOString();
  const to = new Date(Date.UTC(y, m, 1)).toISOString();
  const db = repo.db;

  const decisions = db.all<{ id: string; decision_type: string; rule_set_label: string; is_synthetic: number }>(
    'SELECT id, decision_type, rule_set_label, is_synthetic FROM decision WHERE farm_id = ? AND created_at >= ? AND created_at < ?', farmId, from, to,
  );
  const ids = decisions.map((d) => d.id);
  const inList = ids.length ? `(${ids.map(() => '?').join(',')})` : "('')";
  const outcomes = db.all<{ outcome: string; n: number }>(
    `SELECT outcome, COUNT(*) AS n FROM engine_result WHERE purpose = 'EVALUATION' AND decision_id IN ${inList} GROUP BY outcome`, ...ids,
  );
  const actions = db.all<{ type: string; n: number }>(`SELECT type, COUNT(*) AS n FROM human_action WHERE decision_id IN ${inList} GROUP BY type`, ...ids);
  const external = db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM external_action WHERE decision_id IN ${inList}`, ...ids)?.n ?? 0;
  const executions = db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM execution WHERE decision_id IN ${inList}`, ...ids)?.n ?? 0;
  const execByType = Object.fromEntries(
    db
      .all<{ type: string; n: number }>(`SELECT h.type AS type, COUNT(*) AS n FROM execution e JOIN human_action h ON h.id = e.human_action_id WHERE e.decision_id IN ${inList} GROUP BY h.type`, ...ids)
      .map((r) => [r.type, Number(r.n)]),
  );
  const outcomesRecorded = db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM outcome WHERE decision_id IN ${inList}`, ...ids)?.n ?? 0;
  const byOutcome = Object.fromEntries(outcomes.map((o) => [o.outcome, Number(o.n)]));
  const byAction = Object.fromEntries(actions.map((a) => [a.type, Number(a.n)]));

  // Production data: raw observation totals for the month; FCR only where both inputs exist (DERIVED, O-14 caveat).
  const obs = currentObservations(repo.observations(farmId)).filter((o) => o.observedAt >= from && o.observedAt < to);
  const sum = (code: string) => {
    const xs = obs.filter((o) => o.variableCode === code && o.value !== null);
    if (!xs.length) return null;
    const unit = xs[0]!.unit;
    if (xs.some((o) => o.unit !== unit)) return { total: null, unit, n: xs.length, note: 'Mixed units — not summed.' };
    return { total: xs.reduce((s, o) => s + (o.value ?? 0), 0), unit, n: xs.length, note: null, ids: xs.map((o) => o.id), base: xs[0]! };
  };
  const feed = sum('FEED_SUPPLIED');
  const gain = sum('BIOMASS_GAIN');
  const mortality = sum('MORTALITY_COUNT');
  let fcr: unknown = { available: false, reason: 'FEED_SUPPLIED and BIOMASS_GAIN totals are both required.' };
  if (feed?.total != null && gain?.total != null && 'base' in feed && 'base' in gain && feed.base && gain.base) {
    try {
      const d = computeFcr(
        { ...feed.base, id: `SUM(${feed.ids!.length})`, value: feed.total },
        { ...gain.base, id: `SUM(${gain.ids!.length})`, value: gain.total },
        repo.now(),
      );
      fcr = { available: true, value: d.value, unit: d.unit, dataStatus: d.dataStatus, note: d.derivation.note, method: d.derivation.methodReference };
    } catch (e) {
      fcr = { available: false, reason: e instanceof FormulaError ? e.message : String(e) };
    }
  }
  const strip = (x: ReturnType<typeof sum>) => (x ? { total: x.total, unit: x.unit, observations: x.n, note: x.note } : null);
  const rejectedObs = obs.filter((o) => o.qualityStatus === 'INVALID' || o.qualityStatus === 'SUSPECT').length;
  const changes = repo.ruleSets(farmId).filter((r) => r.createdAt >= from && r.createdAt < to && r.producedByChangeId);

  return {
    farm: { id: farm.id, name: farm.name, isSynthetic: farm.isSynthetic },
    month,
    labels: farm.isSynthetic ? ['SYNTHETIC', 'DEMO DATA — not real farm performance'] : [],
    note: 'Categories are reported separately. AQUA-GRID produces no combined performance score. Internal report — not an official regulatory filing.',
    decisions: { total: decisions.length, byDecisionType: groupCount(decisions.map((d) => d.decision_type)) },
    systemOutcomes: {
      title: 'Engine outcomes',
      recommend: byOutcome.RECOMMEND ?? 0,
      feasibleUnranked: byOutcome.FEASIBLE_UNRANKED ?? 0,
      hold: byOutcome.HOLD ?? 0,
      noFeasibleOption: byOutcome.NO_FEASIBLE_OPTION ?? 0,
      assessmentRecorded: byOutcome.ASSESSMENT_RECORDED ?? 0,
    },
    recommendationsHandled: {
      title: 'Human decisions on system recommendations',
      approved: byAction.APPROVE ?? 0,
      revised: byAction.REVISE ?? 0,
      rejected: byAction.REJECT ?? 0,
      executedAsRecommended: execByType.APPROVE ?? 0,
      executedAfterRevision: execByType.REVISE ?? 0,
    },
    unrankedChoices: {
      title: 'Choices without a system ranking (not recommendations)',
      chosenWithoutRanking: byAction.CHOOSE_WITHOUT_RANKING ?? 0,
      executedWithoutRanking: execByType.CHOOSE_WITHOUT_RANKING ?? 0,
      closedNoSelection: byAction.CLOSE_NO_SELECTION ?? 0,
    },
    externalActions: { title: 'Actions outside AQUA-GRID (not recommended or approved by AQUA-GRID)', count: external },
    followThrough: { executionsRecorded: executions, outcomesRecorded },
    production: {
      title: 'Recorded production data (raw, not a score)',
      feedSupplied: strip(feed),
      biomassGain: strip(gain),
      mortality: strip(mortality),
      fcr,
    },
    dataQuality: { observations: obs.length, invalidOrSuspect: rejectedObs },
    governance: { ruleSetVersionsActivated: changes.map((r) => ({ line: r.line, version: r.version, note: r.note })) },
  };
}

function groupCount(xs: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const x of xs) out[x] = (out[x] ?? 0) + 1;
  return out;
}
