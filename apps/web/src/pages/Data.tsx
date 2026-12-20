import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api } from '../api.ts';
import type { PageProps } from '../App.tsx';
import { Chip, ErrorBox, fmt, hasRole, Loading, PageHeader, useAsync } from '../ui.tsx';

interface Obs {
  id: string;
  cageId: string | null;
  variableCode: string;
  value: number | null;
  unit: string;
  observedAt: string;
  sourceId: string;
  dataStatus: string;
  qualityStatus: string;
  supersedesId: string | null;
  isSynthetic: boolean;
  validation: { valid: boolean; issues: { check: string; message: string }[] };
}
interface View {
  observations: Obs[];
  latestIds: string[];
  supersededCount: number;
}
interface Variable {
  code: string;
  name: string;
  canonicalUnit: string;
  allowedUnits: string[];
  physicalMin: number | null;
  physicalMax: number | null;
  description: string;
  openNote: string | null;
}
interface Source {
  id: string;
  name: string;
  type: string;
  qualityStatus: string;
  isSynthetic: boolean;
}
interface Provenance {
  observation: Obs & { recordedAt: string; recordedBy: string | null; note: string | null };
  source: Source | null;
  variable: Variable | null;
  derivation: { methodReference: string; sourceObservationIds: string[]; calculatedAt: string; note?: string } | null;
  supersedes: (Obs & { recordedAt: string })[];
  supersededBy: Obs | null;
  validation: { valid: boolean; issues: { check: string; message: string }[] };
  audit: { seq: number; at: string; actorId: string | null; event: string; hash: string }[];
}

function ProvenancePanel({ id, close }: { id: string; close: () => void }) {
  const { data, error } = useAsync(() => api.get<Provenance>(`/api/observations/${id}`), [id]);
  return (
    <section className="card stack" aria-label="Provenance">
      <div className="spread">
        <h2>Provenance</h2>
        <button type="button" className="btn sm ghost" onClick={close}>
          Close
        </button>
      </div>
      <ErrorBox error={error} />
      {data && (
        <>
          <span className="mono small">{data.observation.id}</span>
          <span style={{ fontSize: 14 }}>
            <strong>{data.variable?.name ?? data.observation.variableCode}</strong>: {data.observation.value ?? '—'} {data.observation.unit}
          </span>
          <span className="hstack">
            <Chip value={data.observation.dataStatus} />
            <Chip value={data.observation.qualityStatus} />
            {data.observation.isSynthetic && <Chip value="SYNTHETIC" />}
          </span>
          <span className="small">
            Observed {fmt(data.observation.observedAt)} · recorded {fmt(data.observation.recordedAt)} by {data.observation.recordedBy ?? 'system'}
          </span>
          <span className="small">
            Source: {data.source?.name ?? data.observation.sourceId} ({data.source?.type}, quality {data.source?.qualityStatus})
          </span>
          {data.derivation && (
            <span className="small">
              Derived by {data.derivation.methodReference} from {data.derivation.sourceObservationIds.join(', ')}
            </span>
          )}
          {data.supersedes.length > 0 && (
            <div className="stack-sm">
              <span className="small strong">Corrects earlier value{data.supersedes.length > 1 ? 's' : ''} (kept, never overwritten):</span>
              {data.supersedes.map((o) => (
                <span key={o.id} className="small muted">
                  {o.value} {o.unit} · {o.qualityStatus} · recorded {fmt(o.recordedAt)}
                </span>
              ))}
            </div>
          )}
          {data.supersededBy && <span className="small tone-amber strong">Superseded by a later correction ({data.supersededBy.value} {data.supersededBy.unit}).</span>}
          <span className="small strong">Validation</span>
          {data.validation.valid ? (
            <span className="small tone-green strong">All six checks passed</span>
          ) : (
            data.validation.issues.map((i) => (
              <span key={i.check + i.message} className="small tone-red">
                {i.check}: {i.message}
              </span>
            ))
          )}
          <span className="small strong">Audit</span>
          {data.audit.map((e) => (
            <span key={e.seq} className="xs muted mono">
              #{e.seq} {e.event} · {fmt(e.at)} · {e.hash.slice(0, 10)}…
            </span>
          ))}
        </>
      )}
    </section>
  );
}

export function DataPage({ farm, user, query }: PageProps) {
  const [cageId, setCageId] = useState(query.cage ?? '');
  const [filterVar, setFilterVar] = useState('');
  const [prov, setProv] = useState<string | null>(null);
  const detail = useAsync(() => api.get<{ cages: { id: string; name: string }[] }>(`/api/farms/${farm.id}`), [farm.id]);
  const variables = useAsync(() => api.get<Variable[]>('/api/variables'), []);
  const sources = useAsync(() => api.get<Source[]>('/api/data-sources'), []);
  const view = useAsync(() => api.get<View>(`/api/farms/${farm.id}/observations${cageId ? `?cageId=${cageId}` : ''}`), [farm.id, cageId]);
  const [err, setErr] = useState<unknown>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [form, setForm] = useState({ variableCode: query.variable || 'DO', value: '', unit: '', sourceId: '', dataStatus: 'MEASURED', qualityStatus: 'UNCHECKED', observedAt: '' });
  const [csv, setCsv] = useState('');
  const formRef = useRef<HTMLFormElement>(null);
  const canRecord = hasRole(user, farm.id, 'OPERATOR') || hasRole(user, farm.id, 'DATA_STEWARD');
  const variable = variables.data?.find((v) => v.code === form.variableCode);
  const source = form.sourceId || sources.data?.find((s) => s.isSynthetic === farm.isSynthetic)?.id || '';

  useEffect(() => {
    if ((query.record || query.variable) && formRef.current) formRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [query.record, query.variable, variables.data]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    try {
      await api.post('/api/observations', {
        farmId: farm.id,
        cageId: cageId || null,
        variableCode: form.variableCode,
        value: form.value === '' ? null : Number(form.value),
        unit: form.unit || variable?.allowedUnits[0],
        observedAt: form.observedAt ? new Date(form.observedAt).toISOString() : new Date().toISOString(),
        sourceId: source,
        dataStatus: form.dataStatus,
        qualityStatus: form.qualityStatus,
      });
      setMsg(query.from ? `Recorded. You can now re-run ${query.from} on current data.` : 'Observation recorded. Raw values are never overwritten.');
      setForm({ ...form, value: '' });
      view.reload();
    } catch (x) {
      setErr(x);
    }
  };

  const importCsv = async () => {
    setErr(null);
    setMsg(null);
    try {
      const r = await api.post<{ accepted: number; rejected: number; results: { row: number; ok: boolean; errors?: string[] }[] }>(`/api/farms/${farm.id}/observations/import`, { csv });
      const bad = r.results.filter((x) => !x.ok).map((x) => `row ${x.row}: ${x.errors?.join('; ')}`);
      setMsg(`CSV: ${r.accepted} accepted, ${r.rejected} rejected.${bad.length ? ` ${bad.join(' | ')}` : ''}`);
      view.reload();
    } catch (x) {
      setErr(x);
    }
  };

  const rows = (view.data?.observations ?? []).filter((o) => !filterVar || o.variableCode === filterVar);
  const failing = rows.filter((o) => !o.validation.valid);

  return (
    <>
      <PageHeader
        crumbs={`${farm.name} / Data & Validation`}
        title="Data & Validation"
        actions={
          <label className="field" style={{ minWidth: 220 }}>
            Cage
            <select value={cageId} onChange={(e) => setCageId(e.target.value)}>
              <option value="">All cages and farm-level</option>
              {detail.data?.cages.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        }
      >
        <span className="small muted">Six checks on every value: missing, unit, range, timestamp, source quality, cross-variable consistency.</span>
      </PageHeader>
      <main className="page">
        <ErrorBox error={view.error ?? err} />
        {msg && <div className="notice">{msg}</div>}
        <section className="grid-4">
          <div className="card kpi">
            <span className="k">Current values</span>
            <span className="v">{rows.length}</span>
            <span className="d">{view.data?.supersededCount ?? 0} superseded values kept in history</span>
          </div>
          <div className="card kpi">
            <span className="k">Validation failures</span>
            <span className={`v ${failing.length ? 'tone-red' : 'tone-green'}`}>{failing.length}</span>
            <span className="d">{failing.length ? failing.map((f) => f.variableCode).join(', ') : 'All shown values pass'}</span>
          </div>
          <div className="card kpi">
            <span className="k">Non-measured</span>
            <span className="v">{rows.filter((o) => o.dataStatus !== 'MEASURED').length}</span>
            <span className="d">ESTIMATED, PROXY or DERIVED values</span>
          </div>
          <div className="card kpi">
            <span className="k">Variables</span>
            <span className="v">{variables.data?.length ?? '—'}</span>
            <span className="d">in the catalogue</span>
          </div>
        </section>

        <div className="row">
          <section className="card" style={{ flex: '2 1 560px', minWidth: 0 }}>
            <div className="card-head">
              <h2>Observations</h2>
              <select className="input" aria-label="Filter by variable" value={filterVar} onChange={(e) => setFilterVar(e.target.value)}>
                <option value="">All variables</option>
                {variables.data?.map((v) => (
                  <option key={v.code} value={v.code}>
                    {v.code}
                  </option>
                ))}
              </select>
            </div>
            <Loading loading={view.loading && !view.data} />
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Variable</th>
                    <th>Value</th>
                    <th>Status</th>
                    <th>Observed</th>
                    <th>Validation</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((o) => (
                    <tr key={o.id}>
                      <td>
                        <strong>{o.variableCode}</strong>
                        <div className="xs muted">
                          {detail.data?.cages.find((c) => c.id === o.cageId)?.name.split(' — ')[0] ?? 'Farm-level'}
                          {view.data?.latestIds.includes(o.id) && ' · latest'}
                          {o.supersedesId && ' · correction'}
                        </div>
                      </td>
                      <td>
                        {o.value ?? '—'} {o.unit}
                      </td>
                      <td>
                        <span className="hstack" style={{ gap: 4 }}>
                          <Chip value={o.dataStatus} />
                          {o.qualityStatus !== 'VALID' && <Chip value={o.qualityStatus} />}
                        </span>
                      </td>
                      <td className="small">{fmt(o.observedAt)}</td>
                      <td className="small">
                        {o.validation.valid ? (
                          <span className="tone-green strong">Passed</span>
                        ) : (
                          o.validation.issues.map((i) => (
                            <div key={i.check + i.message} className="tone-red">
                              {i.check}: {i.message}
                            </div>
                          ))
                        )}
                      </td>
                      <td>
                        <button type="button" className="btn sm ghost" onClick={() => setProv(o.id)}>
                          Provenance
                        </button>
                      </td>
                    </tr>
                  ))}
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={6} className="muted">
                        No observations.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <div className="col-1">
            {prov && <ProvenancePanel id={prov} close={() => setProv(null)} />}
            <section className="card">
              <form ref={formRef} className="stack" onSubmit={submit} aria-label="Record an observation">
                <h2>Record an observation</h2>
                {query.from && <div className="callout warn small">Resolving HOLD on {query.from}: record the missing {query.variable || 'input'} for this cage.</div>}
                {!canRecord && <div className="callout warn small">Only an Operator or Data Steward can record observations.</div>}
                <span className="small muted">Saved to {cageId ? detail.data?.cages.find((c) => c.id === cageId)?.name : 'the farm (no cage)'}.</span>
                <div className="form-row">
                  <label className="field">
                    Variable
                    <select value={form.variableCode} onChange={(e) => setForm({ ...form, variableCode: e.target.value, unit: '' })}>
                      {variables.data?.map((v) => (
                        <option key={v.code} value={v.code}>
                          {v.code} — {v.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="form-row">
                  <label className="field">
                    Value
                    <input value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} inputMode="decimal" required />
                  </label>
                  <label className="field">
                    Unit
                    <select value={form.unit || variable?.allowedUnits[0] || ''} onChange={(e) => setForm({ ...form, unit: e.target.value })}>
                      {variable?.allowedUnits.map((u) => (
                        <option key={u}>{u}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="form-row">
                  <label className="field">
                    Data status
                    <select value={form.dataStatus} onChange={(e) => setForm({ ...form, dataStatus: e.target.value })}>
                      <option>MEASURED</option>
                      <option>ESTIMATED</option>
                      <option>PROXY</option>
                    </select>
                  </label>
                  <label className="field">
                    Quality
                    <select value={form.qualityStatus} onChange={(e) => setForm({ ...form, qualityStatus: e.target.value })}>
                      <option>UNCHECKED</option>
                      <option>VALID</option>
                      <option>SUSPECT</option>
                      <option>INVALID</option>
                    </select>
                  </label>
                </div>
                <label className="field">
                  Source
                  <select value={source} onChange={(e) => setForm({ ...form, sourceId: e.target.value })}>
                    {sources.data?.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Observed at (empty = now)
                  <input type="datetime-local" value={form.observedAt} onChange={(e) => setForm({ ...form, observedAt: e.target.value })} />
                </label>
                <span className="xs muted">DERIVED values come only from registered calculations, so they cannot be typed in.</span>
                <button type="submit" className="btn primary block" disabled={!canRecord}>
                  Record observation
                </button>
              </form>
            </section>
            <section className="card stack">
              <h2>Import CSV</h2>
              <span className="xs muted mono wrap-any">cage_id,variable_code,value,unit,observed_at,source_id,data_status,quality_status</span>
              <textarea className="input" rows={5} value={csv} onChange={(e) => setCsv(e.target.value)} aria-label="CSV content" />
              <button type="button" className="btn outline block" onClick={importCsv} disabled={!csv.trim() || !canRecord}>
                Import and validate
              </button>
              <span className="xs muted">Each row is validated on its own; rejected rows are reported, never dropped silently.</span>
            </section>
          </div>
        </div>

        <section className="card">
          <h2 style={{ marginBottom: 12 }}>Variable catalogue</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Name</th>
                  <th>Units</th>
                  <th>Physical bounds</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {variables.data?.map((v) => (
                  <tr key={v.code}>
                    <td className="mono">{v.code}</td>
                    <td>{v.name}</td>
                    <td>
                      {v.allowedUnits.join(', ')} <span className="muted">(canonical {v.canonicalUnit})</span>
                    </td>
                    <td className="small">
                      {v.physicalMin ?? '—'} … {v.physicalMax ?? '—'}
                    </td>
                    <td className="small muted">{v.openNote ?? v.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="xs muted" style={{ margin: '8px 0 0' }}>
            Bounds are only those implied by the unit (e.g. no negative mass). No biological limit is invented.
          </p>
        </section>
      </main>
    </>
  );
}
