import { useState, type ReactNode } from 'react';
import { CardPdfButton } from '../export/ExportButtons.tsx';
import { api, type CardOption, type Check, type DecisionCard } from '../api.ts';
import type { PageProps } from '../App.tsx';
import { Chip, ErrorBox, fmt, go, hasRole, Loading, PageHeader, parseParams, title, useAsync } from '../ui.tsx';

export const SYNTHETIC_METHOD_LABEL = 'SYNTHETIC DEMO SCORING METHOD — NOT SCIENTIFICALLY VALIDATED — NOT APPROVED FOR PRODUCTION';
const NOT_RECOMMENDED = 'CHOSEN WITHOUT RANKING — NOT RECOMMENDED BY AQUA-GRID.';

const MAP: [string, string[]][] = [
  ['Intake', ['DRAFT', 'VALIDATED', 'EVALUATED']],
  ['Data gate', ['HOLD']],
  ['Recommendation', ['RECOMMENDED', 'APPROVED', 'REVISED', 'REJECTED']],
  ['No ranking', ['FEASIBLE_UNRANKED', 'CHOSEN_WITHOUT_RANKING', 'CLOSED_NO_SELECTION']],
  ['Follow-through', ['EXECUTED', 'OUTCOME_RECORDED', 'CLOSED']],
];

function stateTone(s: string): string {
  if (s === 'HOLD') return 'amber';
  if (s === 'REJECTED') return 'red';
  if (s === 'FEASIBLE_UNRANKED' || s === 'CHOSEN_WITHOUT_RANKING' || s === 'CLOSED_NO_SELECTION') return 'blue';
  return '';
}

/** Branch-aware lifecycle (Arch v0.3.3, 14 states): the path taken, the current state, and what can still follow. */
export function Lifecycle({ card }: { card: DecisionCard }) {
  const lc = card.lifecycle;
  const past = lc.taken.slice(0, -1);
  return (
    <div>
      <ol aria-label="Lifecycle" className="lifecycle">
        {past.map((s, i) => (
          <li key={`${s}${i}`} className="taken">
            {title(s)}
          </li>
        ))}
        <li className={`current ${stateTone(lc.current)}`} aria-current="step">
          {title(lc.current)}
        </li>
        {lc.next.length > 0 && <li className="sep">then</li>}
        {lc.next.map((s, i) => (
          <li key={s} className="next" style={{ display: 'contents' }}>
            {i > 0 && <span className="sep">or</span>}
            <span className="next-step">
              {title(s)}
            </span>
          </li>
        ))}
        {lc.terminal && (
          <li className="sep">
            — end of this record{lc.current === 'HOLD' ? (card.rerun.by ? `; re-run as ${card.rerun.by}` : '; re-running creates a new decision') : ''}
          </li>
        )}
      </ol>
      <details style={{ marginTop: 8 }}>
        <summary>Full lifecycle map</summary>
        <div className="lifemap">
          {MAP.map(([name, states]) => (
            <div key={name} style={{ display: 'contents' }}>
              <span className="muted">{name}</span>
              <span>
                {states.map((s) => (
                  <span key={s} className={`node${s === lc.current ? ' cur' : lc.taken.includes(s) ? ' on' : ''}`}>
                    {title(s)}
                  </span>
                ))}
              </span>
            </div>
          ))}
        </div>
        <p className="xs muted" style={{ margin: '6px 0 0' }}>
          NO FEASIBLE OPTION is an engine outcome, not a state: the record stays Evaluated and allows an external action.
        </p>
      </details>
    </div>
  );
}

function paramMain(o: CardOption): { value: string; unit: string } | null {
  const entries = Object.entries(o.parameters).filter(([k]) => !k.startsWith('demo_'));
  const first = entries[0] ?? Object.entries(o.parameters)[0];
  if (!first) return null;
  const [k, v] = first;
  const unit = k.endsWith('_kg_per_day') ? 'kg/day' : k.replaceAll('_', ' ');
  return { value: String(v), unit };
}

function checkLine(c: Check, tone: 'red' | 'amber') {
  return (
    <span key={c.checkId} className={`line tone-${tone}`} title={c.source ?? undefined}>
      {tone === 'red' ? 'RED' : 'AMBER'} · {c.label}: {c.value} {c.unit}
      {c.synthetic && ' (synthetic cut-off)'}
    </span>
  );
}

export function OptionCard({ o, card }: { o: CardOption; card: DecisionCard }) {
  const v = o.verdict;
  const rec = card.recommendation?.optionId === o.id;
  const main = paramMain(o);
  let chip: ReactNode;
  if (!v) chip = <Chip value="NOT EVALUATED" tone="grey" />;
  else if (!v.feasible) chip = <Chip value="RED · NOT FEASIBLE" tone="red" />;
  else {
    const state = v.cautions.length ? 'AMBER' : 'GREEN';
    chip = <Chip value={v.rank ? `${state} · RANK ${v.rank}` : `${state} · FEASIBLE`} tone={state === 'AMBER' ? 'amber' : 'green'} />;
  }
  const prefs = card.profile.moduleRoles.filter((r) => r.effect === 'PREFERENCE').map((r) => [r.module, o.modules[r.module]] as const);
  return (
    <div className={`opt${rec ? ' rec' : v && !v.feasible ? ' red' : ''}`} data-testid="option-card">
      <div className="spread">
        <span className="strong">
          {o.key} · {o.label}
        </span>
        {chip}
      </div>
      {main && (
        <span className="big">
          {main.value} <small>{main.unit}</small>
        </span>
      )}
      {v?.blockingChecks.map((c) => checkLine(c, 'red'))}
      {v?.cautions.map((c) => checkLine(c, 'amber'))}
      {v &&
        Object.entries(v.constraintSummaries).map(([m, s]) => (
          <span key={m} className={`line ${s.state === 'GREEN' ? 'tone-green' : 'muted'}`}>
            {title(m)}: {s.display}
          </span>
        ))}
      {v && prefs.map(([m, r]) => {
        if (!r) return null;
        const ok = r.status === 'OK';
        const approved = r.methodApproved === true;
        return (
          <span key={m} className="line muted">
            {title(m)}{' '}
            {ok ? (
              <>
                {Math.round(Number(r.rawValue) * 100) / 100} {String(r.unit ?? '')}
                {r.synthetic === true ? ' · synthetic method' : approved ? ' · approved method' : ' · info only, method not approved'}
              </>
            ) : (
              <>unavailable — {String(r.reason ?? '')}</>
            )}
          </span>
        );
      })}
      {!v && <span className="line muted">Not evaluated: the data gate stopped this decision before any check or score.</span>}
      {o.origin === 'REVISION' && <span className="xs muted">Added by revision</span>}
    </div>
  );
}

function Panel({ children, heading }: { children: ReactNode; heading: string }) {
  return (
    <section className="card stack" style={{ gap: 12, padding: '16px 18px' }}>
      <h2 style={{ fontSize: 15 }}>{heading}</h2>
      {children}
    </section>
  );
}

function DecisionPanel({ card, onDone, canAct, canNote, actorName }: { card: DecisionCard; onDone: (c: DecisionCard) => void; canAct: boolean; canNote: boolean; actorName: string }) {
  const id = card.decision.id;
  const a = card.allowedActions;
  const [err, setErr] = useState<unknown>(null);
  const [mode, setMode] = useState<string | null>(null);
  const [ackC, setAckC] = useState(false);
  const [ackU, setAckU] = useState(false);
  const [reason, setReason] = useState('');
  const [optionId, setOptionId] = useState('');
  const [newLabel, setNewLabel] = useState('Operator option');
  const [newParams, setNewParams] = useState('');
  const [text, setText] = useState('');
  const [params, setParams] = useState('');
  const [proposes, setProposes] = useState(false);
  const [extId, setExtId] = useState('');
  const busy = useState(false);

  const post = async (path: string, body: unknown) => {
    setErr(null);
    busy[1](true);
    try {
      const r = await api.post<{ card: DecisionCard }>(`/api/decisions/${id}/${path}`, body);
      setMode(null);
      setReason('');
      setText('');
      setParams('');
      setAckC(false);
      setAckU(false);
      onDone(r.card);
    } catch (e) {
      setErr(e);
    } finally {
      busy[1](false);
    }
  };
  const safe = (fn: () => unknown) => () => {
    try {
      fn();
    } catch (e) {
      setErr(e);
    }
  };

  const rec = card.options.find((o) => o.id === card.recommendation?.optionId);
  const needC = (opt: CardOption | undefined) => Boolean(opt?.verdict?.cautions.length);
  const needU = card.acknowledgements.uncertaintyRequired;
  const acks = (opt: CardOption | undefined, unknownOption = false) => (
    <>
      {(needC(opt) || unknownOption) && (
        <label className="check">
          <input type="checkbox" checked={ackC} onChange={(e) => setAckC(e.target.checked)} />
          <span>
            {unknownOption ? 'If the new option is AMBER, I acknowledge the caution.' : `I acknowledge the AMBER caution: ${opt?.verdict?.cautions.map((c) => c.label.toLowerCase()).join(', ')}.`}
          </span>
        </label>
      )}
      {needU && (
        <label className="check">
          <input type="checkbox" checked={ackU} onChange={(e) => setAckU(e.target.checked)} />
          <span>I acknowledge that {card.criticalItems.acceptedNonMeasured.map((x) => `${x.dataStatus} ${x.variableCode.toLowerCase()}`).join(', ')} influences this decision.</span>
        </label>
      )}
    </>
  );
  const reasonField = (
    <label className="field">
      Reason (required)
      <input value={reason} onChange={(e) => setReason(e.target.value)} />
    </label>
  );

  if (!canAct) {
    return (
      <Panel heading="Your decision">
        <p className="small muted" style={{ margin: 0 }}>
          {actorName ? `${actorName} cannot act on this decision.` : 'Select an acting user.'} Decision actions are taken by an Operator.
        </p>
        {canNote && a.includes('LEARNING_NOTE') && <NoteForm text={text} setText={setText} proposes={proposes} setProposes={setProposes} submit={() => post('learning-notes', { text, proposesRuleChange: proposes })} />}
        <ErrorBox error={err} />
      </Panel>
    );
  }

  return (
    <Panel heading="Your decision">
      <ErrorBox error={err} />
      {a.includes('APPROVE') && rec && (
        <>
          {acks(rec)}
          <button
            type="button"
            className="btn primary block"
            disabled={(needC(rec) && !ackC) || (needU && !ackU) || busy[0]}
            onClick={() => post('approve', { cautionAcknowledged: ackC, uncertaintyAcknowledged: ackU })}
          >
            {(needC(rec) && !ackC) || (needU && !ackU) ? 'Tick the acknowledgements to approve' : `Approve ${rec.label}`}
          </button>
          <div className="hstack" style={{ flexWrap: 'nowrap' }}>
            <button type="button" className="btn outline" style={{ flex: 1 }} onClick={() => setMode(mode === 'revise' ? null : 'revise')} aria-expanded={mode === 'revise'}>
              Revise
            </button>
            <button type="button" className="btn danger" style={{ flex: 1 }} onClick={() => setMode(mode === 'reject' ? null : 'reject')} aria-expanded={mode === 'reject'}>
              Reject
            </button>
          </div>
          {mode === 'revise' && (
            <div className="drawer">
              <label className="field">
                Revise to
                <select value={optionId} onChange={(e) => setOptionId(e.target.value)}>
                  <option value="">New parameters</option>
                  {card.options
                    .filter((o) => o.verdict?.feasible && o.id !== rec.id)
                    .map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.key} · {o.label}
                      </option>
                    ))}
                </select>
              </label>
              {!optionId && (
                <>
                  <label className="field">
                    Label
                    <input value={newLabel} onChange={(e) => setNewLabel(e.target.value)} />
                  </label>
                  <label className="field">
                    Parameters
                    <input value={newParams} onChange={(e) => setNewParams(e.target.value)} placeholder="ration_kg_per_day=820, demo_production_score=70" />
                  </label>
                </>
              )}
              {reasonField}
              {acks(card.options.find((o) => o.id === optionId), !optionId)}
              <button
                type="button"
                className="btn primary block"
                disabled={reason.trim().length < 3 || busy[0]}
                onClick={safe(() =>
                  post(
                    'revise',
                    optionId
                      ? { optionId, reason, cautionAcknowledged: ackC, uncertaintyAcknowledged: ackU }
                      : { newOption: { label: newLabel, parameters: parseParams(newParams) }, reason, cautionAcknowledged: ackC, uncertaintyAcknowledged: ackU },
                  ),
                )}
              >
                Submit revision
              </button>
              <span className="xs muted">The revision is rechecked against current data. RED is always refused.</span>
            </div>
          )}
          {mode === 'reject' && (
            <div className="drawer">
              {reasonField}
              <button type="button" className="btn danger block" disabled={reason.trim().length < 3 || busy[0]} onClick={() => post('reject', { reason })}>
                Reject — nothing will be executed
              </button>
            </div>
          )}
          {!mode && <span className="small muted">Revise and reject need a reason. A revision is rechecked; RED is always refused.</span>}
        </>
      )}

      {a.includes('CHOOSE_WITHOUT_RANKING') && (
        <>
          <div className="callout label">{NOT_RECOMMENDED}</div>
          <label className="field">
            Feasible option
            <select value={optionId} onChange={(e) => setOptionId(e.target.value)}>
              <option value="">Select…</option>
              {card.options
                .filter((o) => o.verdict?.feasible)
                .map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.key} · {o.label}
                  </option>
                ))}
            </select>
          </label>
          {reasonField}
          {acks(card.options.find((o) => o.id === optionId))}
          <button
            type="button"
            className="btn primary block"
            disabled={!optionId || reason.trim().length < 3 || (needC(card.options.find((o) => o.id === optionId)) && !ackC) || (needU && !ackU) || busy[0]}
            onClick={() => post('choose', { optionId, reason, cautionAcknowledged: ackC, uncertaintyAcknowledged: ackU })}
          >
            Choose without ranking
          </button>
          <button type="button" className="btn ghost block" disabled={reason.trim().length < 3 || busy[0]} onClick={() => post('close-no-selection', { reason })}>
            Close with no selection
          </button>
        </>
      )}

      {a.includes('RERUN_WITH_CURRENT_DATA') && (
        <>
          <p className="small muted" style={{ margin: 0 }}>
            This record stays on HOLD. Add the missing reading, then re-run: a new decision is evaluated on current data and linked to this one.
          </p>
          <div className="hstack" style={{ flexWrap: 'nowrap' }}>
            <a className="btn outline" style={{ flex: 1 }} href={`#/data?cage=${card.decision.cage?.id ?? ''}&variable=${card.criticalItems.failures[0]?.variableCode ?? ''}&from=${id}`}>
              Add reading
            </a>
            <button
              type="button"
              className="btn primary"
              style={{ flex: 1 }}
              disabled={busy[0]}
              onClick={async () => {
                setErr(null);
                try {
                  const c = await api.post<DecisionCard>(`/api/decisions/${id}/rerun`);
                  go(`decision/${c.decision.id}`);
                } catch (e) {
                  setErr(e);
                }
              }}
            >
              Re-run
            </button>
          </div>
        </>
      )}

      {a.includes('RECORD_EXTERNAL_ACTION') && (
        <div className={a.includes('RERUN_WITH_CURRENT_DATA') ? 'drawer' : 'stack'}>
          <button type="button" className="btn outline block" onClick={() => setMode(mode === 'external' ? null : 'external')} aria-expanded={mode === 'external'}>
            Record an action taken outside AQUA-GRID
          </button>
          {mode === 'external' && (
            <>
              <div className="callout warn small">It is labelled “Not recommended or approved by AQUA-GRID”. The engine verdict does not change.</div>
              <label className="field">
                Action taken
                <input value={text} onChange={(e) => setText(e.target.value)} />
              </label>
              {reasonField}
              <label className="field">
                Parameters (optional, informational post-hoc check)
                <input value={params} onChange={(e) => setParams(e.target.value)} placeholder="ration_kg_per_day=600" />
              </label>
              <button
                type="button"
                className="btn primary block"
                disabled={text.trim().length < 3 || reason.trim().length < 3 || busy[0]}
                onClick={safe(() => post('external-actions', { action: text, reason, ...(params.trim() ? { parameters: parseParams(params) } : {}) }))}
              >
                Record external action
              </button>
            </>
          )}
        </div>
      )}

      {card.externalActions.length > 0 && (
        <div className="drawer">
          <label className="field">
            Outcome of an external action
            <select value={extId} onChange={(e) => setExtId(e.target.value)}>
              <option value="">Select…</option>
              {card.externalActions.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.action}
                </option>
              ))}
            </select>
          </label>
          {extId && (
            <>
              <label className="field">
                What happened
                <input value={reason} onChange={(e) => setReason(e.target.value)} />
              </label>
              <button type="button" className="btn ghost block" disabled={reason.trim().length < 3} onClick={() => post('outcome', { summary: reason, externalActionId: extId })}>
                Save outcome
              </button>
            </>
          )}
        </div>
      )}

      {a.includes('RECORD_EXECUTION') && (
        <>
          <label className="field">
            Executed parameters
            <input value={params} onChange={(e) => setParams(e.target.value)} placeholder={Object.entries(card.options.find((o) => o.id === card.humanActions.at(-1)?.optionId)?.parameters ?? {}).map(([k, v]) => `${k}=${v}`).join(', ')} />
          </label>
          <label className="field">
            Deviation from the decided action (optional)
            <input value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <button type="button" className="btn primary block" disabled={busy[0]} onClick={safe(() => post('execution', { executedParameters: parseParams(params), deviationNote: text || null }))}>
            Record execution
          </button>
        </>
      )}

      {a.includes('RECORD_OUTCOME') && (
        <>
          <label className="field">
            Actual outcome
            <textarea value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <button type="button" className="btn primary block" disabled={text.trim().length < 3 || busy[0]} onClick={() => post('outcome', { summary: text })}>
            Record outcome
          </button>
          <span className="xs muted">Expected vs actual is not compared: no validated expected-effect method exists.</span>
        </>
      )}

      {a.includes('LEARNING_NOTE') && a.length === 1 && (
        <NoteForm text={text} setText={setText} proposes={proposes} setProposes={setProposes} submit={() => post('learning-notes', { text, proposesRuleChange: proposes })} />
      )}
      {a.includes('LEARNING_NOTE') && a.length > 1 && (
        <details>
          <summary>Add a learning note</summary>
          <div style={{ marginTop: 8 }}>
            <NoteForm text={text} setText={setText} proposes={proposes} setProposes={setProposes} submit={() => post('learning-notes', { text, proposesRuleChange: proposes })} />
          </div>
        </details>
      )}
    </Panel>
  );
}

function NoteForm({ text, setText, proposes, setProposes, submit }: { text: string; setText: (s: string) => void; proposes: boolean; setProposes: (b: boolean) => void; submit: () => void }) {
  return (
    <div className="stack">
      <label className="field">
        Learning note
        <textarea value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <label className="check">
        <input type="checkbox" checked={proposes} onChange={(e) => setProposes(e.target.checked)} />
        <span>Propose a rule change (it never changes rules by itself)</span>
      </label>
      <button type="button" className="btn ghost block" disabled={text.trim().length < 3} onClick={submit}>
        Save note
      </button>
    </div>
  );
}

function OutcomeBox({ card }: { card: DecisionCard }) {
  const rec = card.options.find((o) => o.id === card.recommendation?.optionId);
  const main = rec ? paramMain(rec) : null;
  const synthetic = card.engine.rankingNote.includes(SYNTHETIC_METHOD_LABEL);
  if (card.outcome === 'RECOMMEND' && rec) {
    return (
      <section className="rec-box">
        <span className="k">System recommendation</span>
        <span className="v">
          {rec.label}
          {main && ` · ${main.value} ${main.unit}`}
        </span>
        <span className="small" style={{ color: 'var(--ink-2)' }}>
          {card.engine.rankingNote.replace(` ${SYNTHETIC_METHOD_LABEL}.`, '')}
          {rec.verdict?.cautions.length ? ' Feasible with an AMBER caution.' : ''}
        </span>
        {synthetic && (
          <span style={{ marginTop: 6 }}>
            <span className="chip demo" style={{ whiteSpace: 'normal', display: 'inline-block', lineHeight: 1.4 }}>
              {SYNTHETIC_METHOD_LABEL}
            </span>
          </span>
        )}
      </section>
    );
  }
  const map: Record<string, [string, string]> = {
    FEASIBLE_UNRANKED: ['blue', 'No recommendation — options not ranked'],
    HOLD: ['amber', 'HOLD — insufficient data, nothing evaluated'],
    NO_FEASIBLE_OPTION: ['red', 'No feasible option — no recommendation'],
    ASSESSMENT_RECORDED: ['blue', 'Assessment recorded — no recommendation'],
  };
  const [tone, head] = map[card.outcome] ?? ['blue', card.outcome];
  return (
    <section className={`rec-box ${tone}`}>
      <span className="k">System outcome</span>
      <span className="v">{head}</span>
      {card.outcome === 'FEASIBLE_UNRANKED' && <span className="small">{card.engine.rankingNote}</span>}
      {card.engine.holdReasons.map((r) => (
        <span key={r} className="small">
          {r}
        </span>
      ))}
      {card.criticalItems.failures
        .map((f) => `${f.variableCode}: ${f.reasons.join(' ')}`)
        .filter((t) => !card.engine.holdReasons.some((r) => r.includes(t)))
        .map((t) => (
          <span key={t} className="small">
            {t}
          </span>
        ))}
    </section>
  );
}

export function CardView({ card, onChange, canAct, canNote, actorName, headerAction }: { card: DecisionCard; onChange?: (c: DecisionCard) => void; canAct?: boolean; canNote?: boolean; actorName?: string; headerAction?: ReactNode }) {
  const d = card.decision;
  const n = Math.min(card.options.length, 3) || 1;
  const latestHistory = card.governanceHistory.at(-1);
  // Inputs the validation gate (critical items) or a registered method read; the rest is context on record.
  const methodVars = new Set(['FEED_PRICE']);
  const used = card.inputs.filter((i) => card.criticalItems.usedObservationIds.includes(i.observationId) || methodVars.has(i.variableCode));
  const other = card.inputs.filter((i) => !used.includes(i));

  return (
    <>
      <header className="page-header" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
        <div className="spread">
          <div className="crumbs">
            <a href="#/overview">Overview</a> / <a href="#/library">Decision Library</a> / {d.id}
          </div>
          {headerAction}
        </div>
        <div className="hstack" style={{ gap: 12 }}>
          <h1 style={{ margin: 0 }}>
            {d.title.split(' — ')[0]} — {d.cage?.name.split(' — ')[0] ?? d.farm.name}
          </h1>
          <span className="mono small muted">{d.id}</span>
          {d.labels.map((l) => (
            <Chip key={l} value={l} tone="demo" />
          ))}
          <Chip value={card.status} />
        </div>
        <Lifecycle card={card} />
        {(card.rerun.of || card.rerun.by) && (
          <span className="small muted">
            {card.rerun.of && (
              <>
                Re-run of <a href={`#/decision/${card.rerun.of}`}>{card.rerun.of}</a> (held for missing data).{' '}
              </>
            )}
            {card.rerun.by && (
              <>
                Re-run as <a href={`#/decision/${card.rerun.by}`}>{card.rerun.by}</a>.
              </>
            )}
          </span>
        )}
      </header>

      <div className="row card-page">
        <div className="col-2">
          <OutcomeBox card={card} />

          {card.options.length > 0 && (
            <section aria-label="Options" className="grid-3" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
              {card.options.map((o) => (
                <OptionCard key={o.id} o={o} card={card} />
              ))}
            </section>
          )}

          <section className="card" style={{ padding: '16px 18px' }}>
            <h2 style={{ fontSize: 15, marginBottom: 8 }}>Inputs used</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Variable</th>
                    <th>Value</th>
                    <th>Status</th>
                    <th>Age</th>
                  </tr>
                </thead>
                <tbody>
                  {used.map((i) => {
                    const acc = card.criticalItems.acceptedNonMeasured.find((x) => x.variableCode === i.variableCode);
                    return (
                      <tr key={i.observationId}>
                        <td>{i.variableCode.replaceAll('_', ' ').toLowerCase()}</td>
                        <td>
                          {i.value} {i.unit}
                        </td>
                        <td className={acc ? 'tone-amber strong' : ''}>
                          {i.dataStatus}
                          {acc && ` · accepted for ${acc.feeds.toLowerCase()}`}
                          {i.isSynthetic && ' · synthetic'}
                        </td>
                        <td>{Math.round(i.ageHours)} h</td>
                      </tr>
                    );
                  })}
                  {card.criticalItems.failures.map((f) => (
                    <tr key={`f-${f.variableCode}`}>
                      <td>{f.variableCode.replaceAll('_', ' ').toLowerCase()}</td>
                      <td>—</td>
                      <td className="tone-red strong">{f.reasons.join(' ')}</td>
                      <td>—</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {other.length > 0 && (
              <details style={{ marginTop: 8 }}>
                <summary>Other latest values on record ({other.length})</summary>
                <p className="small muted" style={{ margin: '6px 0 0' }}>
                  {other.map((i) => `${i.variableCode.replaceAll('_', ' ').toLowerCase()} ${i.value} ${i.unit} (${i.dataStatus}, ${Math.round(i.ageHours)} h)`).join(' · ')}
                </p>
              </details>
            )}
          </section>

          <section className="card stack" style={{ padding: '16px 18px' }}>
            <h2 style={{ fontSize: 15 }}>Why (from the engine trace)</h2>
            <p className="explain">{card.explanation?.text}</p>
            <p className="small muted" style={{ margin: 0 }}>
              {card.expectedEffects.note}
            </p>
            {card.economicComparison.length > 0 && (
              <p className="small muted" style={{ margin: 0 }}>
                Economic comparison ({card.economicComparison[0]!.methodId}, {card.economicComparison[0]!.usedForRanking ? 'used for ranking' : 'information only'}):{' '}
                {card.economicComparison.map((e) => `${e.label} ${Math.round(e.value * 100) / 100} ${e.unit}`).join(' · ')}
              </p>
            )}
            <details>
              <summary>Show the {card.engine.rulesFired.length} rules fired</summary>
              <ol className="rules">
                {card.engine.rulesFired.map((r, i) => (
                  <li key={i}>
                    <strong>{r.rule}</strong> {r.detail}
                  </li>
                ))}
              </ol>
              <p className="xs muted mono">trace {card.explanation?.traceHash.slice(0, 16)}… · {card.explanation?.generator}</p>
            </details>
          </section>

          {(card.humanActions.length > 0 || card.externalActions.length > 0 || card.executions.length > 0 || card.learningNotes.length > 0) && (
            <section className="card stack" style={{ padding: '16px 18px' }}>
              <h2 style={{ fontSize: 15 }}>Decision record</h2>
              {card.humanActions.map((h) => (
                <div key={h.id} className={`record${h.label ? ' label' : ''}`}>
                  <span className="strong">
                    {title(h.type)} · {card.options.find((o) => o.id === h.optionId)?.label ?? 'no option'}
                  </span>
                  <span className="xs muted">
                    {h.actorId} · {fmt(h.at)} · caution ack {h.cautionAcknowledged ? 'yes' : 'no'} · uncertainty ack {h.uncertaintyAcknowledged ? 'yes' : 'no'}
                  </span>
                  {h.reason && <span className="small">Reason: {h.reason}</span>}
                  {h.label && <span className="small strong">{h.label}</span>}
                  {h.recheck && <span className="xs">Recheck at selection: {h.recheck.feasible ? 'feasible' : h.recheck.reasons.join('; ')}</span>}
                </div>
              ))}
              {card.externalActions.map((x) => (
                <div key={x.id} className="record ext">
                  <span className="strong">{x.label}</span>
                  <span className="small">
                    {x.action} — {x.reason}
                  </span>
                  {x.posthoc && <span className="xs">Post-hoc (informational): {x.posthoc.feasibleUnderCurrentRules ? 'would pass current checks' : x.posthoc.reasons.join('; ')}</span>}
                  <span className="xs muted">{fmt(x.at)}</span>
                </div>
              ))}
              {card.executions.map((e) => (
                <div key={e.id} className="record">
                  <span className="strong">Executed</span>
                  <span className="small">
                    {Object.entries(e.executedParameters).map(([k, v]) => `${k}=${v}`).join(', ') || '—'}
                    {e.deviationNote && ` · deviation: ${e.deviationNote}`}
                  </span>
                </div>
              ))}
              {card.outcomes.map((o) => (
                <div key={o.id} className="record">
                  <span className="strong">Outcome{o.externalActionId ? ' (after external action)' : ''}</span>
                  <span className="small">{o.summary}</span>
                </div>
              ))}
              {card.learningNotes.map((l) => (
                <div key={l.id} className="record">
                  <span className="strong">Learning note{l.proposesRuleChange ? ' · proposes a rule change' : ''}</span>
                  <span className="small">{l.text}</span>
                </div>
              ))}
            </section>
          )}
        </div>

        <aside className="col-1">
          {onChange && card.allowedActions.length > 0 && (
            <DecisionPanel card={card} onDone={onChange} canAct={Boolean(canAct)} canNote={Boolean(canNote)} actorName={actorName ?? ''} />
          )}

          <section className="card stack" style={{ padding: '16px 18px' }}>
            <h2 style={{ fontSize: 15 }}>Rule set &amp; governance</h2>
            <span style={{ fontSize: 13 }}>
              {card.ruleSet.line} line, version {card.ruleSet.version} · <Chip value={card.ruleSet.label} />
            </span>
            {card.governanceHistory
              .slice()
              .reverse()
              .map((h) => (
                <div key={h.version} className="stack-sm">
                  <span className="small">
                    <strong>v{h.version}</strong>: {h.change ? h.change.summary : h.note}
                  </span>
                  {h.change && (
                    <span className="hstack" style={{ gap: 4 }}>
                      {h.change.approvals.map((ap) => (
                        <Chip key={ap.kind} value={`${ap.kind === 'SCIENTIFIC_VALIDATION' ? 'SV' : ap.kind === 'GOVERNANCE_APPROVAL' ? 'GA' : 'DS'} ${ap.status.replace('REQUIRED_', '')}`} tone={ap.status === 'REQUIRED_COMPLETED' ? 'green' : ap.status === 'NOT_REQUIRED' ? 'grey' : ap.status === 'REQUIRED_REFUSED' ? 'red' : 'amber'} title={`${title(ap.kind)}: ${ap.status}${ap.by ? ` by ${ap.by}` : ''}`} />
                      ))}
                    </span>
                  )}
                </div>
              ))}
            {latestHistory && <span className="xs muted">SV = scientific validation · GA = independent governance approval · DS = Data Steward approval (TR-16).</span>}
            <span className="small muted">
              Module roles: {card.profile.moduleRoles.map((r) => `${title(r.module)} ${r.priority.toLowerCase()} · ${r.effect.replaceAll('_', ' ').toLowerCase()}`).join('; ')}.
            </span>
          </section>

          <section className="card stack-sm" style={{ padding: '16px 18px', gap: 6 }}>
            <h2 style={{ fontSize: 15 }}>Environment</h2>
            <span style={{ fontSize: 13 }}>Capacity dependency: {card.profile.capacityDependency.replaceAll('_', ' ').toLowerCase()}</span>
            <span className="small muted">{card.capacity.verified ? 'Verified carrying capacity on record.' : `No verified carrying capacity — headroom not computed (${card.capacity.reason}).`}</span>
            {card.recommendation &&
              (() => {
                const s = card.options.find((o) => o.id === card.recommendation?.optionId)?.verdict?.constraintSummaries.ENVIRONMENT;
                return s ? <span className="small">Recommended option: {s.display}</span> : null;
              })()}
          </section>
        </aside>
      </div>
    </>
  );
}

export function CardPage({ decisionId, user, users, farm }: PageProps & { decisionId: string }) {
  const { data, error, loading, setData } = useAsync(() => api.get<DecisionCard>(`/api/decisions/${decisionId}`), [decisionId]);
  return (
    <>
      {error && (
        <>
          <PageHeader crumbs="Decision Library" title="Decision Card" />
          <div className="page">
            <ErrorBox error={error} />
          </div>
        </>
      )}
      <Loading loading={loading && !data} />
      {data && (
        <CardView
          card={data}
          onChange={setData}
          canAct={hasRole(user, farm.id, 'OPERATOR')}
          canNote={['OPERATOR', 'MANAGER', 'DATA_STEWARD'].some((r) => hasRole(user, farm.id, r))}
          actorName={user?.name ?? ''}
          headerAction={<CardPdfButton card={data} users={users} />}
        />
      )}
    </>
  );
}
