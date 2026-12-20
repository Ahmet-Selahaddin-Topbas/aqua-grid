import { useState } from 'react';
import { api } from '../api.ts';
import type { PageProps } from '../App.tsx';
import { ErrorBox, fmt, PageHeader, useAsync } from '../ui.tsx';
import { DataExportButton } from '../export/ExportButtons.tsx';

interface AuditEvent {
  seq: number;
  at: string;
  actorId: string | null;
  entity: string;
  entityId: string;
  event: string;
  payload: unknown;
  prevHash: string;
  hash: string;
}

export function AuditPage({ users, farm }: PageProps) {
  const [entity, setEntity] = useState('');
  const [limit, setLimit] = useState(200);
  const verify = useAsync(() => api.get<{ ok: boolean; brokenAtSeq: number | null; count: number }>('/api/audit/verify'), []);
  const events = useAsync(() => api.get<AuditEvent[]>(`/api/audit?limit=${limit}${entity ? `&entity=${entity}` : ''}`), [entity, limit]);
  const [open, setOpen] = useState<number | null>(null);
  const name = (id: string | null) => (id ? (users.find((u) => u.id === id)?.name ?? id) : 'system');
  const v = verify.data;
  return (
    <>
      <PageHeader
        crumbs={`${farm.name} / Audit trail`}
        title="Audit trail"
        actions={
          <>
            <button type="button" className="btn outline" onClick={() => verify.reload()}>
              Verify chain now
            </button>
            <DataExportButton farm={farm} />
          </>
        }
      >
        <span className="small muted">Every write appends an event whose SHA-256 hash includes the previous one. The database refuses UPDATE and DELETE on audit and decision-memory tables.</span>
      </PageHeader>
      <main className="page">
        <ErrorBox error={verify.error ?? events.error} />
        {v &&
          (v.ok ? (
            <div className="callout info" role="status">
              <strong>Chain intact.</strong> {v.count} events verified from the first event to the latest.
            </div>
          ) : (
            <div className="callout bad" role="alert">
              <strong>Integrity warning:</strong> verification fails at event #{v.brokenAtSeq}. Records after this point cannot be trusted until the cause is investigated.
            </div>
          ))}
        <section className="card">
          <div className="card-head">
            <h2>Events (newest first)</h2>
            <div className="hstack">
              <select className="input" aria-label="Filter by entity" value={entity} onChange={(e) => setEntity(e.target.value)}>
                <option value="">All entities</option>
                {['decision', 'observation', 'rule_change', 'rule_set', 'role_assignment', 'reference_value', 'detection_result', 'farm'].map((x) => (
                  <option key={x} value={x}>
                    {x}
                  </option>
                ))}
              </select>
              <select className="input" aria-label="Number of events" value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
                {[50, 200, 1000].map((n) => (
                  <option key={n} value={n}>
                    Last {n}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>When</th>
                  <th>Actor</th>
                  <th>Event</th>
                  <th>Entity</th>
                  <th>Hash ← previous</th>
                </tr>
              </thead>
              <tbody>
                {events.data?.map((e) => (
                  <tr key={e.seq} className="clickable" onClick={() => setOpen(open === e.seq ? null : e.seq)}>
                    <td className={v && !v.ok && v.brokenAtSeq !== null && e.seq >= v.brokenAtSeq ? 'tone-red strong' : ''}>{e.seq}</td>
                    <td className="small">{fmt(e.at)}</td>
                    <td className="small">{name(e.actorId)}</td>
                    <td className="small">
                      <strong>{e.event.replaceAll('_', ' ').toLowerCase()}</strong>
                      {open === e.seq && <pre className="xs mono" style={{ whiteSpace: 'pre-wrap', margin: '6px 0 0' }}>{JSON.stringify(e.payload, null, 2)}</pre>}
                    </td>
                    <td className="small mono">
                      {e.entity}:{e.entityId.slice(0, 20)}
                    </td>
                    <td className="xs mono muted">
                      {e.hash.slice(0, 10)} ← {e.prevHash.slice(0, 10)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </>
  );
}
