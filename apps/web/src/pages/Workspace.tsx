import { useState } from 'react';
import { api, type DecisionCard } from '../api.ts';
import type { PageProps } from '../App.tsx';
import { Chip, ErrorBox, go, hasRole, Loading, PageHeader, parseParams, title, useAsync } from '../ui.tsx';

interface Precheck {
  decisionType: string;
  ruleSet: { line: string; version: number; label: string };
  maturity: string;
  maturityReasons: string[];
  moduleRoles: { module: string; priority: string; effect: string }[];
  capacityDependency: string;
  runnable: boolean;
  holdExpected: boolean;
  criticalItems: {
    failures: { variableCode: string; reasons: string[] }[];
    acceptedNonMeasured: { variableCode: string; dataStatus: string; chainUncertainty: string[]; feeds: string; approvalReference: string | null }[];
    usedObservationIds: string[];
    requiresUncertaintyAcknowledgement: boolean;
  } | null;
  policies: { variableCode: string; feeds: string; acceptedStatuses: string[]; maxAgeHours: number | null }[];
  capacity: { verified: boolean; reason: string } | null;
  environmentalChecks: { checkId: string; label: string; configured: boolean; synthetic: boolean; source: string | null }[];
  approvedMethods: { module: string; methodId: string }[];
  weights: Record<string, number> | null;
}
interface TypeInfo {
  code: string;
  title: string;
  maturity: string;
  openItems: string[];
}

const DEFAULT_OPTIONS = [
  { label: 'Ration 1', params: 'ration_kg_per_day=1150, demo_production_score=90' },
  { label: 'Ration 2', params: 'ration_kg_per_day=950, demo_production_score=80' },
  { label: 'Ration 3', params: 'ration_kg_per_day=700, demo_production_score=55' },
];

export function WorkspacePage({ farm, user, env }: PageProps) {
  const detail = useAsync(() => api.get<{ cages: { id: string; name: string }[]; ruleSets: { line: string; label: string }[] }>(`/api/farms/${farm.id}`), [farm.id]);
  const lines = [...new Set(detail.data?.ruleSets.map((r) => r.line) ?? [])];
  const [line, setLine] = useState(farm.defaultRuleSetLine);
  const [decisionType, setDecisionType] = useState('FEEDING');
  const [cagePick, setCagePick] = useState<string | null>(null);
  const cageId = cagePick ?? detail.data?.cages[0]?.id ?? '';
  const [detectionId, setDetectionId] = useState('');
  const [options, setOptions] = useState(DEFAULT_OPTIONS);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const types = useAsync(() => api.get<TypeInfo[]>(`/api/farms/${farm.id}/decision-types?line=${line}`), [farm.id, line]);
  const pre = useAsync(
    () => api.get<Precheck>(`/api/farms/${farm.id}/precheck?decisionType=${decisionType}&line=${line}${cageId ? `&cageId=${cageId}` : ''}`),
    [farm.id, decisionType, line, cageId],
  );
  const detections = useAsync(() => api.get<{ id: string; sample: { label: string }; recordedAt: string }[]>(`/api/farms/${farm.id}/detections`), [farm.id]);
  const p = pre.data;
  const isOperator = hasRole(user, farm.id, 'OPERATOR');
  const lineLabel = detail.data?.ruleSets.find((r) => r.line === line)?.label ?? env;

  const run = async () => {
    setErr(null);
    setBusy(true);
    try {
      const body: Record<string, unknown> = { farmId: farm.id, cageId: cageId || null, decisionType, ruleSetLine: line };
      if (p?.maturity === 'ASSESSMENT_ONLY') body.detectionId = detectionId || undefined;
      else body.options = options.map((o) => ({ label: o.label, parameters: parseParams(o.params) }));
      const card = await api.post<DecisionCard>('/api/decisions', body);
      go(`decision/${card.decision.id}`);
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader crumbs={`${farm.name} / Decision Workspace`} title="Start a decision">
        <span className="small muted">The operator enters the alternatives. AQUA-GRID checks the data, applies the constraints and ranks only with approved methods.</span>
      </PageHeader>
      <main className="page">
        {!isOperator && <div className="callout warn">Only an Operator can start a decision. Switch the acting user in the sidebar.</div>}
        <ErrorBox error={err ?? types.error ?? pre.error} />
        <div className="row">
          <div className="col-2">
            <section className="card stack">
              <h2>1 · Decision context</h2>
              <div className="form-row">
                <label className="field">
                  Decision type
                  <select value={decisionType} onChange={(e) => setDecisionType(e.target.value)}>
                    {types.data?.map((t) => (
                      <option key={t.code} value={t.code}>
                        {t.title.split(' — ')[0]} — {t.maturity.replaceAll('_', ' ')}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Cage
                  <select value={cageId} onChange={(e) => setCagePick(e.target.value)}>
                    <option value="">No cage (farm level)</option>
                    {detail.data?.cages.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Rule-set line
                  <select value={line} onChange={(e) => setLine(e.target.value)}>
                    {lines.map((l) => (
                      <option key={l}>{l}</option>
                    ))}
                  </select>
                </label>
              </div>
              {p && (
                <div className="hstack">
                  <Chip value={p.maturity} tone={p.maturity === 'ACTIVE' ? 'green' : p.maturity === 'DESIGNED' ? 'grey' : 'blue'} large />
                  <Chip value={`${lineLabel} v${p.ruleSet.version}`} tone="demo" large />
                  {p.moduleRoles.map((r) => (
                    <span key={r.module} className="chip grey">
                      {title(r.module)}: {r.priority.toLowerCase()} · {r.effect.replaceAll('_', ' ').toLowerCase()}
                    </span>
                  ))}
                </div>
              )}
              {p?.maturity === 'DESIGNED' && (
                <div className="callout bad">
                  <strong>This decision type is DESIGNED and cannot run.</strong>
                  <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                    {[...p.maturityReasons, ...(types.data?.find((t) => t.code === decisionType)?.openItems ?? [])].map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            {p && p.maturity === 'ACTIVE' && (
              <section className="card stack">
                <div className="spread">
                  <h2>2 · Alternatives</h2>
                  <button type="button" className="btn sm outline" onClick={() => setOptions([...options, { label: `Option ${options.length + 1}`, params: '' }])}>
                    Add alternative
                  </button>
                </div>
                <span className="small muted">
                  Parameters as name=value, separated by commas. {lineLabel !== 'PRODUCTION' && <><code>demo_production_score</code> feeds the {lineLabel} synthetic scoring method only.</>}
                </span>
                {options.map((o, i) => (
                  <div className="form-row" key={i}>
                    <label className="field" style={{ flex: '1 1 140px' }}>
                      Label
                      <input value={o.label} onChange={(e) => setOptions(options.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                    </label>
                    <label className="field" style={{ flex: '3 1 300px' }}>
                      Parameters
                      <input value={o.params} onChange={(e) => setOptions(options.map((x, j) => (j === i ? { ...x, params: e.target.value } : x)))} />
                    </label>
                    <button type="button" className="btn ghost" onClick={() => setOptions(options.filter((_, j) => j !== i))} disabled={options.length <= 1} aria-label={`Remove ${o.label}`}>
                      Remove
                    </button>
                  </div>
                ))}
              </section>
            )}

            {p && p.maturity === 'ASSESSMENT_ONLY' && (
              <section className="card stack">
                <h2>2 · Detection to assess</h2>
                <span className="small muted">Assessment only: no recommendation, no threshold, no regulatory consequence.</span>
                <select className="input" value={detectionId} onChange={(e) => setDetectionId(e.target.value)} aria-label="Detection result">
                  <option value="">Select a detection result…</option>
                  {detections.data?.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.sample.label} ({new Date(d.recordedAt).toLocaleDateString()})
                    </option>
                  ))}
                </select>
              </section>
            )}

            {p && p.maturity !== 'DESIGNED' && (
              <div className="hstack">
                <button type="button" className="btn primary" onClick={run} disabled={busy || !isOperator || (p.maturity === 'ASSESSMENT_ONLY' && !detectionId)}>
                  Validate &amp; evaluate
                </button>
                <span className="small muted">The engine result is stored in the Decision Library and cannot be edited.</span>
              </div>
            )}
          </div>

          <aside className="col-1">
            <section className="card stack" aria-label="Data readiness">
              <h2 style={{ fontSize: 15 }}>Data readiness</h2>
              <Loading loading={pre.loading && !p} />
              {p && !p.runnable && <span className="small muted">Not evaluated: the decision type cannot run.</span>}
              {p?.criticalItems && (
                <>
                  {p.holdExpected ? (
                    <div className="callout warn small">This decision would go on HOLD with the current data.</div>
                  ) : (
                    <div className="callout info small">Critical inputs are present and usable.</div>
                  )}
                  {p.policies.map((pol) => {
                    const fail = p.criticalItems!.failures.find((f) => f.variableCode === pol.variableCode);
                    const acc = p.criticalItems!.acceptedNonMeasured.find((a) => a.variableCode === pol.variableCode);
                    return (
                      <div key={pol.variableCode} className="spread small">
                        <span>
                          <strong>{pol.variableCode}</strong> <span className="muted">· {pol.feeds.toLowerCase()}</span>
                        </span>
                        {fail ? <Chip value={fail.reasons.some((r) => r.includes('MISSING')) ? 'MISSING' : 'INVALID'} /> : acc ? <Chip value={`${acc.dataStatus} · ACCEPTED`} tone="amber" /> : <Chip value="OK" tone="green" />}
                      </div>
                    );
                  })}
                  {p.criticalItems.failures.map((f) => (
                    <span key={f.variableCode} className="xs tone-red">
                      {f.variableCode}: {f.reasons.join(' ')}
                    </span>
                  ))}
                  {p.criticalItems.requiresUncertaintyAcknowledgement && <span className="xs muted">Accepted non-measured inputs will need an uncertainty acknowledgement.</span>}
                </>
              )}
            </section>
            {p?.runnable && (
              <section className="card stack" aria-label="Checks and methods">
                <h2 style={{ fontSize: 15 }}>Checks and methods</h2>
                {p.environmentalChecks.map((c) => (
                  <div key={c.checkId} className="spread small">
                    <span>{c.label}</span>
                    {c.checkId === 'CARRYING_CAPACITY' ? (
                      <Chip value={p.capacity?.verified ? 'VERIFIED' : 'NOT AVAILABLE'} tone={p.capacity?.verified ? 'green' : 'amber'} title={p.capacity?.reason} />
                    ) : c.checkId === 'NP_PRESSURE' ? (
                      <Chip value="NO METHOD" tone="amber" />
                    ) : (
                      <Chip value={c.synthetic ? 'SYNTHETIC CUT-OFF' : c.configured ? 'SOURCED' : 'NO CUT-OFF'} tone={c.synthetic ? 'demo' : c.configured ? 'green' : 'amber'} title={c.source ?? undefined} />
                    )}
                  </div>
                ))}
                <span className="xs muted">Capacity dependency: {p.capacityDependency.replaceAll('_', ' ').toLowerCase()}. Unavailable applicable checks make the assessment PARTIAL.</span>
                <span className="small strong">Approved preference methods</span>
                {p.approvedMethods.length === 0 && <span className="small muted">None — options will not be ranked.</span>}
                {p.approvedMethods.map((m) => (
                  <span key={m.methodId} className="small">
                    {title(m.module)}: {m.methodId}
                  </span>
                ))}
                <span className="small muted">Weights: {p.weights ? Object.entries(p.weights).map(([k, v]) => `${title(k)} ${v}`).join(', ') : 'none'}</span>
              </section>
            )}
          </aside>
        </div>
      </main>
    </>
  );
}
