import { useState } from 'react';
import { api, type ApprovalRow } from '../api.ts';
import type { PageProps } from '../App.tsx';
import { Chip, ErrorBox, fmt, hasRole, PageHeader, title, useAsync } from '../ui.tsx';

interface Change {
  id: string;
  targetRuleSetLine: string;
  targetLabel: string;
  changeType: string;
  changeClass: string;
  payload: { kind: string } & Record<string, unknown>;
  rationale: string;
  requestedBy: string;
  requestedAt: string;
  status: string;
  canActivate: boolean;
  missing: string[];
  refused: string[];
  approvals: ApprovalRow[];
  activatedAs: { version: number } | null;
}
interface RuleSet {
  id: string;
  line: string;
  version: number;
  label: string;
  note: string;
  createdAt: string;
  producedByChangeId: string | null;
  config: { weights: Record<string, number> | null; approvedMethods: { module: string; methodId: string }[]; thresholds: { checkId: string; synthetic: boolean }[] };
}
interface Assignment {
  id: string;
  userId: string;
  role: string;
  changeClasses: string[];
  validFrom: string;
  validTo: string | null;
  independenceStatement: string | null;
  qualificationReference: string | null;
}
interface Meta {
  approvalMatrix: Record<string, Record<string, boolean>>;
  methods: { preference: { id: string; module: string; description: string; synthetic: boolean }[]; load: { id: string; description: string; synthetic: boolean }[]; npPressureNote: string };
}

const TEMPLATES: Record<string, object> = {
  SET_WEIGHTS: { kind: 'SET_WEIGHTS', weights: { PRODUCTION: 0.6, ECONOMY: 0.4 } },
  APPROVE_METHOD: { kind: 'APPROVE_METHOD', module: 'ECONOMY', methodId: 'RAW_FEED_COST' },
  SET_INPUT_ACCEPTANCE: { kind: 'SET_INPUT_ACCEPTANCE', decisionType: 'FEEDING', variableCode: 'WATER_TEMP', feeds: 'CONTEXT', acceptedStatuses: ['MEASURED', 'ESTIMATED'], methodReference: 'describe the estimation method' },
  ADD_THRESHOLD: {
    kind: 'ADD_THRESHOLD',
    threshold: { checkId: 'DEMO_DO_MIN', module: 'ENVIRONMENT', label: 'Dissolved oxygen (DEMO cut-off)', subject: { kind: 'OBSERVATION', variableCode: 'DO' }, direction: 'LOW_IS_BAD', amberAt: 6, redAt: 4, unit: 'mg/L', source: 'SYNTHETIC — demo only', synthetic: true },
  },
  SET_CAPACITY: { kind: 'SET_CAPACITY', value: 0, unit: 'unit', dataStatus: 'MEASURED', citation: 'source of the verified capacity', evidenceCode: null },
};
const ROLES = ['OPERATOR', 'DATA_STEWARD', 'QUALIFIED_SPECIALIST', 'INDEPENDENT_AUTHORISED_APPROVER', 'MANAGER', 'REVIEWER'];
const SHORT: Record<string, string> = { SCIENTIFIC_VALIDATION: 'Scientific validation', GOVERNANCE_APPROVAL: 'Independent approval', DATA_STEWARD_APPROVAL: 'Data Steward' };

export function GovernancePage({ farm, users, user }: PageProps) {
  const changes = useAsync(() => api.get<Change[]>(`/api/farms/${farm.id}/rule-changes`), [farm.id]);
  const ruleSets = useAsync(() => api.get<RuleSet[]>(`/api/farms/${farm.id}/rule-sets`), [farm.id]);
  const roles = useAsync(() => api.get<Assignment[]>(`/api/farms/${farm.id}/role-assignments`), [farm.id]);
  const refs = useAsync(() => api.get<{ id: string; kind: string; value: number; unit: string; dataStatus: string; status: string; isSynthetic: boolean }[]>(`/api/farms/${farm.id}/reference-values`), [farm.id]);
  const meta = useAsync(() => api.get<Meta>('/api/meta'), []);
  const [err, setErr] = useState<unknown>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [tpl, setTpl] = useState('SET_INPUT_ACCEPTANCE');
  const [payload, setPayload] = useState(JSON.stringify(TEMPLATES.SET_INPUT_ACCEPTANCE, null, 2));
  const [line, setLine] = useState(farm.defaultRuleSetLine);
  const [rationale, setRationale] = useState('');
  const [reference, setReference] = useState<Record<string, string>>({});
  const [ra, setRa] = useState({ userId: '', role: 'REVIEWER', changeClasses: '', independenceStatement: '', qualificationReference: '' });
  const name = (id: string | null) => users.find((u) => u.id === id)?.name ?? id ?? '—';
  const lines = [...new Set(ruleSets.data?.map((r) => r.line) ?? [])];
  const isManager = hasRole(user, farm.id, 'MANAGER');

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setErr(null);
    setMsg(null);
    try {
      await fn();
      setMsg(ok);
      changes.reload();
      ruleSets.reload();
      roles.reload();
      refs.reload();
    } catch (e) {
      setErr(e);
    }
  };
  const attest = (c: Change, path: string, verdict: 'APPROVED' | 'REFUSED') =>
    run(() => api.post(`/api/rule-changes/${c.id}/${path}`, { verdict, reference: reference[c.id] || `${verdict} via panel` }), `${title(verdict)} recorded for ${c.payload.kind}.`);

  const open = (changes.data ?? []).filter((c) => c.status !== 'ACTIVE' && c.status !== 'REFUSED');

  return (
    <>
      <PageHeader crumbs={`${farm.name} / Governance`} title="Governance">
        <span className="small muted">Approvals depend on the change type (Memo v0.4). A requester never validates or approves their own change. Activation creates a new rule-set version; older versions stay as they were.</span>
      </PageHeader>
      <main className="page">
        <ErrorBox error={err ?? changes.error} />
        {msg && <div className="notice">{msg}</div>}

        <section className="grid-4">
          <div className="card kpi">
            <span className="k">Open changes</span>
            <span className="v">{open.length}</span>
            <span className="d">{open.length ? open.map((c) => c.status.toLowerCase()).join(', ') : 'Nothing waiting'}</span>
          </div>
          <div className="card kpi">
            <span className="k">Rule-set versions</span>
            <span className="v">{ruleSets.data?.length ?? '—'}</span>
            <span className="d">{lines.join(' · ')}</span>
          </div>
          <div className="card kpi">
            <span className="k">Role assignments</span>
            <span className="v">{roles.data?.length ?? '—'}</span>
            <span className="d">{new Set(roles.data?.map((r) => r.role)).size} of 6 roles covered</span>
          </div>
          <div className="card kpi">
            <span className="k">Reference values</span>
            <span className="v">{refs.data?.length ?? '—'}</span>
            <span className="d">{refs.data?.length ? 'From approved changes' : 'Carrying capacity OPEN (O-24)'}</span>
          </div>
        </section>

        <section className="card">
          <h2 style={{ marginBottom: 12 }}>Rule changes</h2>
          <div className="stack" style={{ gap: 10 }}>
            {(changes.data ?? []).map((c) => (
              <div key={c.id} className="queue-item" style={{ alignItems: 'flex-start' }}>
                <div className="stack-sm" style={{ flex: '2 1 360px', minWidth: 0 }}>
                  <span className="meta">
                    {c.targetRuleSetLine} line · {c.changeType.replaceAll('_', ' ').toLowerCase()} · requested by {name(c.requestedBy)} · {fmt(c.requestedAt)}
                  </span>
                  <span className="title">{c.payload.kind.replaceAll('_', ' ').toLowerCase().replace(/^\w/, (x) => x.toUpperCase())}</span>
                  <span className="xs muted">{c.rationale}</span>
                  <span className="hstack" style={{ gap: 4, marginTop: 4 }}>
                    {c.approvals.map((a) => (
                      <Chip key={a.kind} value={`${SHORT[a.kind]}: ${a.status.replace('REQUIRED_', '').replaceAll('_', ' ')}`} tone={a.status === 'REQUIRED_COMPLETED' ? 'green' : a.status === 'NOT_REQUIRED' ? 'grey' : a.status === 'REQUIRED_REFUSED' ? 'red' : 'amber'} title={a.by ? `${name(a.by)} · ${a.reference}` : undefined} />
                    ))}
                  </span>
                </div>
                <div className="stack" style={{ flex: '1 1 260px', alignItems: 'stretch' }}>
                  <span className="hstack">
                    <Chip value={c.status} large />
                    {c.activatedAs && <span className="small muted">→ version {c.activatedAs.version}</span>}
                  </span>
                  {c.status !== 'ACTIVE' && c.status !== 'REFUSED' && (
                    <>
                      <input className="input" placeholder="Reference for your attestation" value={reference[c.id] ?? ''} onChange={(e) => setReference({ ...reference, [c.id]: e.target.value })} aria-label="Attestation reference" />
                      <span className="hstack">
                        {c.missing.includes('SCIENTIFIC_VALIDATION') && (
                          <button type="button" className="btn sm outline" onClick={() => attest(c, 'scientific-validation', 'APPROVED')}>
                            Validate
                          </button>
                        )}
                        {c.missing.includes('GOVERNANCE_APPROVAL') && (
                          <button type="button" className="btn sm outline" onClick={() => attest(c, 'governance-approval', 'APPROVED')}>
                            Approve
                          </button>
                        )}
                        {c.missing.includes('DATA_STEWARD_APPROVAL') && (
                          <button type="button" className="btn sm outline" onClick={() => attest(c, 'data-steward-approval', 'APPROVED')}>
                            Steward approve
                          </button>
                        )}
                        {c.missing.length > 0 && (
                          <button type="button" className="btn sm danger" onClick={() => attest(c, c.missing.includes('SCIENTIFIC_VALIDATION') ? 'scientific-validation' : c.missing.includes('GOVERNANCE_APPROVAL') ? 'governance-approval' : 'data-steward-approval', 'REFUSED')}>
                            Refuse
                          </button>
                        )}
                        {c.canActivate && (
                          <button type="button" className="btn sm primary" onClick={() => run(() => api.post(`/api/rule-changes/${c.id}/activate`), 'Activated: a new rule-set version was created.')}>
                            Activate
                          </button>
                        )}
                      </span>
                      <span className="xs muted">{c.missing.length ? `Still required: ${c.missing.map((m) => SHORT[m]).join(', ')}.` : 'All required approvals are present.'} The server checks who may give each one.</span>
                    </>
                  )}
                </div>
              </div>
            ))}
            {changes.data?.length === 0 && <span className="muted small">No rule changes yet.</span>}
          </div>
        </section>

        <div className="row">
          <section className="card stack" style={{ flex: '2 1 480px', minWidth: 0 }}>
            <h2>Request a rule change</h2>
            <div className="form-row">
              <label className="field">
                Template
                <select
                  value={tpl}
                  onChange={(e) => {
                    setTpl(e.target.value);
                    setPayload(JSON.stringify(TEMPLATES[e.target.value], null, 2));
                  }}
                >
                  {Object.keys(TEMPLATES).map((k) => (
                    <option key={k} value={k}>
                      {title(k)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Target line
                <select value={line} onChange={(e) => setLine(e.target.value)}>
                  {lines.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
              </label>
            </div>
            <label className="field">
              Payload (JSON)
              <textarea className="mono" rows={7} value={payload} onChange={(e) => setPayload(e.target.value)} />
            </label>
            <label className="field">
              Rationale
              <input value={rationale} onChange={(e) => setRationale(e.target.value)} />
            </label>
            <button
              type="button"
              className="btn primary"
              style={{ alignSelf: 'flex-start' }}
              disabled={rationale.trim().length < 3}
              onClick={() =>
                run(async () => {
                  let parsed: unknown;
                  try {
                    parsed = JSON.parse(payload);
                  } catch {
                    throw new Error('The payload is not valid JSON.');
                  }
                  await api.post('/api/rule-changes', { farmId: farm.id, targetRuleSetLine: line, payload: parsed, rationale, evidenceReferences: [] });
                }, 'Request recorded. Its change type and required approvals were derived by the server.')
              }
            >
              Submit request
            </button>
          </section>

          <section className="card" style={{ flex: '1 1 320px', minWidth: 0 }}>
            <h2 style={{ marginBottom: 12 }}>Activation requirements</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Change type</th>
                    <th>SV</th>
                    <th>GA</th>
                    <th>DS</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(meta.data?.approvalMatrix ?? {}).map(([t, r]) => (
                    <tr key={t}>
                      <td className="small">{title(t)}</td>
                      <td>{r.SCIENTIFIC_VALIDATION ? 'Yes' : '—'}</td>
                      <td>{r.GOVERNANCE_APPROVAL ? 'Yes' : '—'}</td>
                      <td>{r.DATA_STEWARD_APPROVAL ? 'Yes' : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="xs muted" style={{ margin: '8px 0 0' }}>
              SV scientific validation (Qualified Specialist ≠ requester) · GA independent governance approval (Independent Authorised Approver ≠ requester) · DS Data Steward approval. TEST/DEMO lines waive SV and GA only; preference-input acceptance still needs DS (TR-16).
            </p>
          </section>
        </div>

        <div className="row">
          <section className="card" style={{ flex: '1 1 420px', minWidth: 0 }}>
            <h2 style={{ marginBottom: 12 }}>Rule-set versions</h2>
            <div className="table-wrap">
              <table>
                <tbody>
                  {ruleSets.data?.map((r) => (
                    <tr key={r.id}>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {r.line} v{r.version} <Chip value={r.label} />
                      </td>
                      <td className="small">
                        {r.note}
                        <div className="xs muted">
                          methods: {r.config.approvedMethods.map((m) => m.methodId).join(', ') || 'none'} · weights: {r.config.weights ? Object.entries(r.config.weights).map(([k, v]) => `${k} ${v}`).join(', ') : 'none'} · cut-offs: {r.config.thresholds.length}
                          {r.config.thresholds.some((t) => t.synthetic) && ' (synthetic)'}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="card stack" style={{ flex: '1 1 420px', minWidth: 0 }}>
            <h2>Module methodologies</h2>
            {[...(meta.data?.methods.preference ?? []), ...(meta.data?.methods.load ?? []).map((m) => ({ ...m, module: 'ENVIRONMENT (load)' }))].map((m) => (
              <div key={m.id} className="stack-sm">
                <span className="small">
                  <strong className="mono">{m.id}</strong> · {title(m.module)} {m.synthetic && <Chip value="SYNTHETIC" />}
                </span>
                <span className="xs muted">{m.description}</span>
              </div>
            ))}
            <span className="xs muted">{meta.data?.methods.npPressureNote} A method affects a decision only when the active rule set approves it.</span>
            <h2 style={{ marginTop: 8 }}>Reference values</h2>
            {refs.data?.length ? (
              refs.data.map((v) => (
                <span key={v.id} className="small">
                  {v.kind}: {v.value} {v.unit} <Chip value={v.dataStatus} /> <Chip value={v.status} /> {v.isSynthetic && <Chip value="SYNTHETIC" />}
                </span>
              ))
            ) : (
              <span className="small muted">None. A carrying capacity can only enter through an approved SET_CAPACITY change (MEASURED or DERIVED, never ESTIMATED or PROXY).</span>
            )}
          </section>
        </div>

        <div className="row">
          <section className="card" style={{ flex: '2 1 480px', minWidth: 0 }}>
            <h2 style={{ marginBottom: 12 }}>Role assignments</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Person</th>
                    <th>Role</th>
                    <th>Scope</th>
                    <th>Valid</th>
                  </tr>
                </thead>
                <tbody>
                  {roles.data?.map((a) => (
                    <tr key={a.id}>
                      <td>{name(a.userId)}</td>
                      <td>
                        <Chip value={a.role} tone="grey" />
                      </td>
                      <td className="xs muted">
                        {a.changeClasses.length > 0 && `classes ${a.changeClasses.join(', ')}. `}
                        {a.qualificationReference && `qualification ${a.qualificationReference}. `}
                        {a.independenceStatement}
                      </td>
                      <td className="xs">
                        {fmt(a.validFrom)}
                        {a.validTo && ` – ${fmt(a.validTo)}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="card stack" style={{ flex: '1 1 300px', minWidth: 0 }}>
            <h2>Assign a role</h2>
            {!isManager && <div className="callout warn small">Only a Manager can assign roles.</div>}
            <label className="field">
              Person
              <select value={ra.userId} onChange={(e) => setRa({ ...ra, userId: e.target.value })}>
                <option value="">Select…</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Role
              <select value={ra.role} onChange={(e) => setRa({ ...ra, role: e.target.value })}>
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {title(r)}
                  </option>
                ))}
              </select>
            </label>
            {ra.role === 'INDEPENDENT_AUTHORISED_APPROVER' && (
              <>
                <label className="field">
                  Change classes (comma-separated)
                  <input value={ra.changeClasses} onChange={(e) => setRa({ ...ra, changeClasses: e.target.value })} placeholder="FEASIBILITY, RECOMMENDATION" />
                </label>
                <label className="field">
                  Independence statement
                  <input value={ra.independenceStatement} onChange={(e) => setRa({ ...ra, independenceStatement: e.target.value })} />
                </label>
              </>
            )}
            {ra.role === 'QUALIFIED_SPECIALIST' && (
              <label className="field">
                Qualification reference
                <input value={ra.qualificationReference} onChange={(e) => setRa({ ...ra, qualificationReference: e.target.value })} />
              </label>
            )}
            <button
              type="button"
              className="btn primary"
              disabled={!isManager || !ra.userId}
              onClick={() =>
                run(
                  () =>
                    api.post('/api/role-assignments', {
                      userId: ra.userId,
                      role: ra.role,
                      farmId: farm.id,
                      changeClasses: ra.changeClasses.split(',').map((x) => x.trim().toUpperCase()).filter(Boolean),
                      independenceStatement: ra.independenceStatement || null,
                      qualificationReference: ra.qualificationReference || null,
                    }),
                  'Role assigned.',
                )
              }
            >
              Assign role
            </button>
          </section>
        </div>
      </main>
    </>
  );
}
