import { useState } from 'react';
import { api, type DecisionCard, type LibraryRow } from '../api.ts';
import type { PageProps } from '../App.tsx';
import { ago, Chip, ErrorBox, go, Loading, PageHeader, title, useAsync } from '../ui.tsx';

interface Reading {
  variableCode: string;
  name: string;
  missing: boolean;
  critical: boolean;
  feeds: string | null;
  observationId?: string;
  value?: number | null;
  unit?: string;
  observedAt?: string;
  ageHours?: number;
  dataStatus?: string;
  qualityStatus?: string;
  isSynthetic?: boolean;
  validation?: { valid: boolean; issues: { check: string; message: string }[] };
  threshold?: { checkId: string; state: string | null; synthetic: boolean; label: string } | null;
}
interface QueueItem {
  decisionId: string;
  cageId: string | null;
  cageName: string | null;
  decisionType: string;
  status: string;
  headline: string;
  detail: string | null;
  primary: { kind: string; label: string; variableCode?: string };
}
export interface OverviewData {
  environment: string;
  ruleSet: { line: string; version: number; label: string };
  summary: {
    awaitingAction: { count: number; breakdown: string };
    onHold: { count: number; detail: string };
    pendingRuleChanges: { count: number; detail: string };
    auditChain: { ok: boolean; count: number; brokenAtSeq: number | null };
  };
  queue: QueueItem[];
  cages: { id: string; name: string; readings: Reading[] }[];
  decisionTypes: { code: string; title: string; maturity: string; maturityReasons: string[]; profileSource: string; openItems: string[] }[];
  recentDecisions: (LibraryRow & { cageName: string | null })[];
  readiness: { ready: boolean; met: number; total: number; items: { item: string; met: boolean; note?: string }[]; notReadyBecause: string[] };
}

const AREA_NOTE: Record<string, string> = {
  ACTIVE: 'Runs under the active rule set',
  DESIGNED: 'Cannot run until its open items are resolved',
  ASSESSMENT_ONLY: 'Records an assessment; no recommendation',
};

function Tile({ cage }: { cage: OverviewData['cages'][number] }) {
  const primary = cage.readings.find((r) => r.feeds === 'CONSTRAINT') ?? cage.readings[0];
  const others = cage.readings.filter((r) => r !== primary);
  let tone = 'neutral';
  let stateText = '';
  if (!primary) stateText = 'No key variables configured';
  else if (primary.missing) {
    tone = 'amber';
    stateText = primary.critical ? 'MISSING · critical input' : 'MISSING';
  } else if (!primary.validation?.valid) {
    tone = 'red';
    stateText = `INVALID · ${primary.validation?.issues[0]?.check ?? ''}`;
  } else if (primary.threshold?.state) {
    tone = primary.threshold.state === 'GREEN' ? 'green' : primary.threshold.state === 'AMBER' ? 'amber' : 'red';
    stateText = `${primary.threshold.state} · ${ago(primary.ageHours)}`;
  } else stateText = `${primary.dataStatus} · ${ago(primary.ageHours)}`;
  const stateClass = tone === 'green' ? 'tone-green' : tone === 'amber' ? 'tone-amber' : tone === 'red' ? 'tone-red' : 'muted';
  return (
    <div className={`tile ${tone}`}>
      <span className="small muted">{cage.name.split(' — ')[0]}</span>
      {primary && (
        <>
          <span className="xs muted">{primary.name}</span>
          <span className="big">
            {primary.missing ? '—' : primary.value} {!primary.missing && <small>{primary.unit}</small>}
          </span>
        </>
      )}
      <span className={`xs strong ${stateClass}`}>{stateText}</span>
      {others.map((r) => (
        <span key={r.variableCode} className="xs muted" title={r.validation?.issues.map((i) => i.message).join(' ')}>
          {r.variableCode}: {r.missing ? 'missing' : `${r.value} ${r.unit}`}
          {!r.missing && r.dataStatus !== 'MEASURED' && <> · {r.dataStatus}</>}
          {!r.missing && r.validation && !r.validation.valid && <> · invalid</>}
        </span>
      ))}
    </div>
  );
}

export function OverviewPage({ farm }: PageProps) {
  const { data, error, loading, reload } = useAsync(() => api.get<OverviewData>(`/api/farms/${farm.id}/overview`), [farm.id]);
  const [err, setErr] = useState<unknown>(null);
  const [showReady, setShowReady] = useState(false);

  const act = async (q: QueueItem) => {
    setErr(null);
    if (q.primary.kind === 'RESOLVE_INPUT') return go(`data?cage=${q.cageId ?? ''}&variable=${q.primary.variableCode ?? ''}&from=${q.decisionId}`);
    if (q.primary.kind === 'RERUN') {
      try {
        const card = await api.post<DecisionCard>(`/api/decisions/${q.decisionId}/rerun`);
        return go(`decision/${card.decision.id}`);
      } catch (e) {
        setErr(e);
        return reload();
      }
    }
    return go(`decision/${q.decisionId}`);
  };

  const s = data?.summary;
  const chip = (st: string) => <Chip value={st} large />;

  return (
    <>
      <PageHeader
        crumbs={`${farm.name} / Overview`}
        title="Today on the farm"
        actions={
          <>
            <a className="btn ghost" href="#/data?record=1">
              Record observation
            </a>
            <a className="btn primary" href="#/workspace">
              Start a decision
            </a>
          </>
        }
      />
      <main className="page">
        <ErrorBox error={error ?? err} />
        <Loading loading={loading && !data} />
        {data && s && (
          <>
            <section aria-label="Key figures" className="grid-4">
              <div className="card kpi">
                <span className="k">Awaiting your action</span>
                <span className="v" data-testid="kpi-awaiting">{s.awaitingAction.count}</span>
                <span className="d">{s.awaitingAction.breakdown}</span>
              </div>
              <div className="card kpi">
                <span className="k">On HOLD</span>
                <span className={`v ${s.onHold.count ? 'tone-amber' : ''}`} data-testid="kpi-hold">{s.onHold.count}</span>
                <span className="d">{s.onHold.detail}</span>
              </div>
              <div className="card kpi">
                <span className="k">Pending rule changes</span>
                <span className="v" data-testid="kpi-changes">{s.pendingRuleChanges.count}</span>
                <span className="d">{s.pendingRuleChanges.detail}</span>
              </div>
              <div className="card kpi">
                <span className="k">Audit chain</span>
                <span className={`v ${s.auditChain.ok ? 'tone-green' : 'tone-red'}`} data-testid="kpi-audit">{s.auditChain.ok ? 'Intact' : 'Broken'}</span>
                <span className="d">{s.auditChain.ok ? `${s.auditChain.count} hash-chained events` : `Verification fails at event #${s.auditChain.brokenAtSeq}`}</span>
              </div>
            </section>

            <div className="row">
              <section className="card" style={{ flex: '2 1 520px', minWidth: 0 }}>
                <h2 style={{ marginBottom: 12 }}>Action queue</h2>
                <div className="stack" style={{ gap: 10 }}>
                  {data.queue.length === 0 && <p className="muted small">Nothing needs your attention.</p>}
                  {data.queue.map((q) => (
                    <div className="queue-item" key={q.decisionId} data-testid="queue-item">
                      <div className="stack-sm" style={{ flex: '1 1 340px', minWidth: 0 }}>
                        <span className="meta mono">
                          {q.decisionId} · {q.cageName?.split(' — ')[0] ?? 'Farm'} · {title(q.decisionType)}
                        </span>
                        <span className="title">{q.headline}</span>
                        {q.detail && <span className="xs muted">{q.detail}</span>}
                      </div>
                      <div className="hstack">
                        {chip(q.status)}
                        <button type="button" className={`btn sm ${q.primary.kind === 'REVIEW' || q.primary.kind === 'RERUN' ? 'primary' : 'outline'}`} onClick={() => act(q)}>
                          {q.primary.label}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="card" style={{ flex: '1 1 300px', minWidth: 0 }}>
                <h2 style={{ marginBottom: 12 }}>Cages — latest readings</h2>
                <div className="grid-2">
                  {data.cages.map((c) => (
                    <Tile key={c.id} cage={c} />
                  ))}
                </div>
                <p className="xs muted" style={{ margin: '10px 0 0' }}>
                  {data.environment === 'PRODUCTION' ? 'State against the active rule set.' : 'State against the synthetic DEMO cut-off, not a real threshold.'} Missing critical inputs put decisions on HOLD.
                </p>
              </section>
            </div>

            <section aria-label="Decision areas" className="grid-4">
              {data.decisionTypes.map((d) => (
                <div className="card tight stack" key={d.code}>
                  <span className="strong" style={{ fontSize: 14 }}>
                    {d.title.split(' — ')[0]}
                  </span>
                  <span style={{ alignSelf: 'flex-start' }}>
                    <Chip value={d.profileSource !== 'BASELINE' ? `${d.maturity} · ${data.environment}` : d.maturity} tone={d.maturity === 'ACTIVE' ? 'green' : d.maturity === 'DESIGNED' ? 'grey' : 'blue'} />
                  </span>
                  <span className="small muted" title={[...d.maturityReasons, ...d.openItems].join('\n')}>
                    {d.maturity === 'ACTIVE' && d.profileSource !== 'BASELINE' ? 'Runs with synthetic methods only' : (d.openItems[0]?.split(': ').slice(1).join(': ') ?? AREA_NOTE[d.maturity])}
                  </span>
                </div>
              ))}
            </section>

            <section className="card">
              <div className="card-head">
                <h2>Recent decisions</h2>
                <a href="#/library" className="small strong">
                  Open library
                </a>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Cage</th>
                      <th>Engine outcome</th>
                      <th>Status</th>
                      <th>Rule set</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recentDecisions.map((d) => (
                      <tr key={d.id} className="clickable" onClick={() => go(`decision/${d.id}`)}>
                        <td className="mono">
                          <a href={`#/decision/${d.id}`}>{d.id}</a>
                        </td>
                        <td>{d.cageName?.split(' — ')[0] ?? '—'}</td>
                        <td>{d.outcome.replaceAll('_', ' ')}</td>
                        <td>
                          {d.status.replaceAll('_', ' ')}
                          {d.externalActions > 0 && ` · ${d.externalActions} external action${d.externalActions > 1 ? 's' : ''}`}
                          {d.rerunBy && ' · re-run'}
                        </td>
                        <td>{d.ruleSet}</td>
                      </tr>
                    ))}
                    {data.recentDecisions.length === 0 && (
                      <tr>
                        <td colSpan={5} className="muted">
                          No decisions yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="card" style={{ padding: '14px 20px' }}>
              <div className="spread">
                <div className="stack-sm">
                  <span className="strong" style={{ fontSize: 14 }}>
                    PRODUCTION deployment: {data.readiness.ready ? 'ready' : 'not ready'}
                  </span>
                  <span className="small muted" data-testid="readiness-count">
                    {data.readiness.met} of {data.readiness.total} readiness items met.{' '}
                    {!data.readiness.ready && data.readiness.notReadyBecause.slice(0, 2).join(' ')}
                  </span>
                </div>
                <button type="button" className="btn sm outline" onClick={() => setShowReady(!showReady)} aria-expanded={showReady}>
                  {showReady ? 'Hide checklist' : 'See checklist'}
                </button>
              </div>
              {showReady && (
                <ul className="small" style={{ margin: '12px 0 0', paddingLeft: 18 }}>
                  {data.readiness.items.map((i) => (
                    <li key={i.item} style={{ marginBottom: 4 }}>
                      <span className={i.met ? 'tone-green strong' : 'tone-red strong'}>{i.met ? 'Met' : 'Not met'}</span> — {i.item}
                      {i.note && <span className="muted"> ({i.note})</span>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </main>
    </>
  );
}
