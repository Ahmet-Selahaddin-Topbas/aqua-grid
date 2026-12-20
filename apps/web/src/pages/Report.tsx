import { useState } from 'react';
import { api } from '../api.ts';
import type { PageProps } from '../App.tsx';
import { Chip, ErrorBox, Loading, PageHeader, useAsync } from '../ui.tsx';

type Block = Record<string, unknown> & { title?: string };
type Qty = { total: number | null; unit: string; observations: number; note: string | null } | null;
interface Report {
  month: string;
  labels: string[];
  note: string;
  decisions: { total: number; byDecisionType: Record<string, number> };
  systemOutcomes: Block;
  recommendationsHandled: Block;
  unrankedChoices: Block;
  externalActions: Block;
  followThrough: Block;
  production: { title: string; feedSupplied: Qty; biomassGain: Qty; mortality: Qty; fcr: { available: boolean; value?: number; note?: string; reason?: string; method?: string } };
  dataQuality: Block;
  governance: { ruleSetVersionsActivated: { line: string; version: number; note: string }[] };
}

const LABEL: Record<string, string> = {
  recommend: 'Recommended',
  feasibleUnranked: 'Feasible, not ranked',
  hold: 'HOLD',
  noFeasibleOption: 'No feasible option',
  assessmentRecorded: 'Assessment recorded',
  approved: 'Approved',
  revised: 'Revised',
  rejected: 'Rejected',
  executedAsRecommended: 'Executed as recommended',
  executedAfterRevision: 'Executed after revision',
  chosenWithoutRanking: 'Chosen without ranking',
  executedWithoutRanking: 'Executed without ranking',
  closedNoSelection: 'Closed with no selection',
  count: 'Recorded',
  executionsRecorded: 'Executions recorded',
  outcomesRecorded: 'Outcomes recorded',
  observations: 'Observations',
  invalidOrSuspect: 'Invalid or suspect',
};

function Counts({ b }: { b: Block }) {
  return (
    <table>
      <tbody>
        {Object.entries(b)
          .filter(([k]) => k !== 'title')
          .map(([k, v]) => (
            <tr key={k}>
              <td>{LABEL[k] ?? k}</td>
              <td style={{ textAlign: 'right', fontWeight: 600 }}>{String(v)}</td>
            </tr>
          ))}
      </tbody>
    </table>
  );
}

export function ReportPage({ farm }: PageProps) {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const { data, error, loading } = useAsync(() => api.get<Report>(`/api/farms/${farm.id}/reports/monthly?month=${month}`), [farm.id, month]);
  const q = (x: Qty) => (x ? `${x.total ?? 'mixed units'} ${x.unit} · ${x.observations} obs.` : 'No data this month');
  return (
    <>
      <PageHeader
        crumbs={`${farm.name} / Farm Performance`}
        title="Farm Performance — monthly"
        actions={
          <label className="field">
            Month
            <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
          </label>
        }
      >
        {data && <span className="small muted">{data.note}</span>}
      </PageHeader>
      <main className="page">
        <ErrorBox error={error} />
        <Loading loading={loading && !data} />
        {data && (
          <>
            {data.labels.length > 0 && (
              <span className="hstack">
                <Chip value="SYNTHETIC" large />
                <span className="small muted">{data.labels.slice(1).join(' · ')}</span>
              </span>
            )}
            <section className="grid-4">
              <div className="card kpi">
                <span className="k">Decisions this month</span>
                <span className="v">{data.decisions.total}</span>
                <span className="d">{Object.entries(data.decisions.byDecisionType).map(([k, v]) => `${v} ${k.toLowerCase().replaceAll('_', ' ')}`).join(' · ') || 'None'}</span>
              </div>
              <div className="card kpi">
                <span className="k">Executed as recommended</span>
                <span className="v tone-green">{String(data.recommendationsHandled.executedAsRecommended)}</span>
                <span className="d">Only these follow a system recommendation unchanged</span>
              </div>
              <div className="card kpi">
                <span className="k">Rejected recommendations</span>
                <span className="v">{String(data.recommendationsHandled.rejected)}</span>
                <span className="d">Reason recorded on each</span>
              </div>
              <div className="card kpi">
                <span className="k">Actions outside AQUA-GRID</span>
                <span className="v tone-amber">{String(data.externalActions.count)}</span>
                <span className="d">Not recommended or approved by AQUA-GRID</span>
              </div>
            </section>
            <section className="grid-3">
              {[data.systemOutcomes, data.recommendationsHandled, data.unrankedChoices].map((b) => (
                <div className="card" key={String(b.title)}>
                  <h2 style={{ marginBottom: 10, fontSize: 15 }}>{String(b.title)}</h2>
                  <Counts b={b} />
                </div>
              ))}
            </section>
            <div className="row">
              <section className="card" style={{ flex: '2 1 480px', minWidth: 0 }}>
                <h2 style={{ marginBottom: 10 }}>{data.production.title}</h2>
                <table>
                  <tbody>
                    <tr>
                      <td>Feed supplied</td>
                      <td>{q(data.production.feedSupplied)}</td>
                    </tr>
                    <tr>
                      <td>Biomass gain</td>
                      <td>{q(data.production.biomassGain)}</td>
                    </tr>
                    <tr>
                      <td>Mortality</td>
                      <td>{q(data.production.mortality)}</td>
                    </tr>
                    <tr>
                      <td>FCR (DERIVED)</td>
                      <td>
                        {data.production.fcr.available ? (
                          <>
                            <strong>{data.production.fcr.value?.toFixed(3)}</strong> <span className="xs muted">{data.production.fcr.note}</span>
                          </>
                        ) : (
                          <span className="muted">Not available: {data.production.fcr.reason}</span>
                        )}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </section>
              <section className="col-1">
                <div className="card">
                  <h2 style={{ marginBottom: 10, fontSize: 15 }}>Follow-through and data</h2>
                  <Counts b={{ ...data.followThrough, ...data.dataQuality }} />
                </div>
                <div className="card stack">
                  <h2 style={{ fontSize: 15 }}>Rule-set versions activated</h2>
                  {data.governance.ruleSetVersionsActivated.map((g) => (
                    <span key={`${g.line}${g.version}`} className="small">
                      {g.line} v{g.version}: {g.note}
                    </span>
                  ))}
                  {data.governance.ruleSetVersionsActivated.length === 0 && <span className="small muted">None</span>}
                </div>
              </section>
            </div>
          </>
        )}
      </main>
    </>
  );
}
