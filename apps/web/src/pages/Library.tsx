import { useState } from 'react';
import { api, type LibraryRow } from '../api.ts';
import type { PageProps } from '../App.tsx';
import { Chip, ErrorBox, fmt, go, Loading, PageHeader, title, useAsync } from '../ui.tsx';

const OUTCOMES = ['RECOMMEND', 'HOLD', 'NO_FEASIBLE_OPTION', 'FEASIBLE_UNRANKED', 'ASSESSMENT_RECORDED'];
const STATUSES = ['DRAFT', 'HOLD', 'VALIDATED', 'EVALUATED', 'RECOMMENDED', 'FEASIBLE_UNRANKED', 'CHOSEN_WITHOUT_RANKING', 'CLOSED_NO_SELECTION', 'APPROVED', 'REVISED', 'REJECTED', 'EXECUTED', 'OUTCOME_RECORDED', 'CLOSED'];
const TYPES = ['FEEDING', 'MARINE_CAPACITY_NP', 'VALUE_CREATION', 'MICROPLASTIC_QUALITY'];

export function LibraryPage({ farm }: PageProps) {
  const detail = useAsync(() => api.get<{ cages: { id: string; name: string }[] }>(`/api/farms/${farm.id}`), [farm.id]);
  const [f, setF] = useState({ decisionType: '', outcome: '', status: '', cageId: '', from: '', to: '' });
  const [text, setText] = useState('');
  const qs = new URLSearchParams({ farmId: farm.id, ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)) }).toString();
  const { data, error, loading } = useAsync(() => api.get<LibraryRow[]>(`/api/decisions?${qs}`), [qs]);
  const cageName = (id: string | null) => detail.data?.cages.find((c) => c.id === id)?.name.split(' — ')[0] ?? '—';
  const rows = (data ?? []).filter((d) => !text || d.id.toLowerCase().includes(text.toLowerCase()));
  const sel = (key: keyof typeof f, label: string, values: string[]) => (
    <label className="field">
      {label}
      <select value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })}>
        <option value="">Any</option>
        {values.map((v) => (
          <option key={v} value={v}>
            {title(v)}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <>
      <PageHeader crumbs={`${farm.name} / Decision Library`} title="Decision Library">
        <span className="small muted">Append-only memory. Each record keeps its rule-set version, inputs, engine result, human actions, outcomes and notes. Nothing can be edited.</span>
      </PageHeader>
      <main className="page">
        <section className="card">
          <div className="form-row">
            <label className="field">
              Search by ID
              <input value={text} onChange={(e) => setText(e.target.value)} placeholder="AG-DEMO-2026-…" />
            </label>
            {sel('decisionType', 'Decision type', TYPES)}
            {sel('outcome', 'Engine outcome', OUTCOMES)}
            {sel('status', 'Status', STATUSES)}
            <label className="field">
              Cage
              <select value={f.cageId} onChange={(e) => setF({ ...f, cageId: e.target.value })}>
                <option value="">Any</option>
                {detail.data?.cages.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name.split(' — ')[0]}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              From
              <input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} />
            </label>
            <label className="field">
              To
              <input type="date" value={f.to.slice(0, 10)} onChange={(e) => setF({ ...f, to: e.target.value ? `${e.target.value}T23:59:59Z` : '' })} />
            </label>
          </div>
        </section>
        <ErrorBox error={error} />
        <Loading loading={loading && !data} />
        <section className="card">
          <div className="card-head">
            <h2>{rows.length} decision{rows.length === 1 ? '' : 's'}</h2>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Type</th>
                  <th>Cage</th>
                  <th>Engine outcome</th>
                  <th>Status</th>
                  <th>Rule set</th>
                  <th>Linked</th>
                  <th>Created</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((d) => (
                  <tr key={d.id} className="clickable" onClick={() => go(`decision/${d.id}`)}>
                    <td className="mono">
                      <a href={`#/decision/${d.id}`} onClick={(e) => e.stopPropagation()}>
                        {d.id}
                      </a>
                    </td>
                    <td>{title(d.decisionType)}</td>
                    <td>{cageName(d.cageId)}</td>
                    <td>
                      <Chip value={d.outcome} />
                    </td>
                    <td>
                      <Chip value={d.status} />
                    </td>
                    <td className="small">
                      {d.ruleSet} {d.isSynthetic && <Chip value="SYNTHETIC" />}
                    </td>
                    <td className="small">
                      {d.externalActions > 0 && <div className="tone-amber">{d.externalActions} external action{d.externalActions > 1 ? 's' : ''}</div>}
                      {d.rerunOf && <div>re-run of {d.rerunOf}</div>}
                      {d.rerunBy && <div>re-run as {d.rerunBy}</div>}
                    </td>
                    <td className="small">{fmt(d.createdAt)}</td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={8} className="muted">
                      No decisions match these filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </>
  );
}
