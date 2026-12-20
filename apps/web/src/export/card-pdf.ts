/**
 * Decision Card as a PDF, written from the stored card record (not a screenshot of the page), so every line in
 * it is a field of the record. Standard PDF fonts only: no font files, works offline and under a strict CSP.
 */
import { jsPDF } from 'jspdf';
import type { CardOption, Check, DecisionCard } from '../api.ts';

const SYNTHETIC_METHOD = 'SYNTHETIC DEMO SCORING METHOD — NOT SCIENTIFICALLY VALIDATED — NOT APPROVED FOR PRODUCTION';

/** Standard PDF fonts cover Windows-1252 only; map the few other characters the records use. */
const MAP: Record<string, string> = { '≠': '!=', '≥': '>=', '≤': '<=', '→': '->', '←': '<-', 'ı': 'i', 'ş': 's', 'Ş': 'S', 'ğ': 'g', 'Ğ': 'G', 'İ': 'I', '−': '-', '\u00a0': ' ' };
const CP1252_EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');
export function pdfText(s: string): string {
  return [...s].map((ch) => {
    const c = ch.codePointAt(0)!;
    if (c === 10 || (c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || CP1252_EXTRA.has(ch)) return ch;
    return MAP[ch] ?? '?';
  }).join('');
}

const title = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replaceAll('_', ' ');
const when = (iso: string) => iso.replace('T', ' ').replace(/\.\d+Z$|Z$/, ' UTC');

const C = {
  ink: [20, 33, 43], muted: [90, 104, 115], line: [225, 230, 235], teal: [11, 107, 120], navy: [14, 34, 51],
  green: [28, 107, 63], amber: [138, 83, 0], red: [158, 42, 34], blue: [29, 74, 138], demoBg: [252, 231, 166], demoText: [92, 67, 0], head: [247, 249, 250],
} as const;
type Rgb = readonly [number, number, number];
const toneOf = (s: string | null | undefined): Rgb => (s === 'GREEN' ? C.green : s === 'AMBER' ? C.amber : s === 'RED' ? C.red : C.ink);

function paramMain(o: CardOption): string | null {
  const entries = Object.entries(o.parameters).filter(([k]) => !k.startsWith('demo_'));
  const first = entries[0] ?? Object.entries(o.parameters)[0];
  if (!first) return null;
  const [k, v] = first;
  return `${v} ${k.endsWith('_kg_per_day') ? 'kg/day' : k.replaceAll('_', ' ')}`;
}
const checkText = (c: Check, tone: 'RED' | 'AMBER') => `${tone} · ${c.label}: ${c.value ?? '—'} ${c.unit ?? ''}${c.synthetic ? ' (synthetic cut-off)' : ''}`;

const OUTCOME_HEAD: Record<string, string> = {
  FEASIBLE_UNRANKED: 'No recommendation — options not ranked',
  HOLD: 'HOLD — insufficient data, nothing evaluated',
  NO_FEASIBLE_OPTION: 'No feasible option — no recommendation',
  ASSESSMENT_RECORDED: 'Assessment recorded — no recommendation',
};

export interface CardPdfContext {
  generatedAt: string;
  auditChain: { ok: boolean; count: number; brokenAtSeq: number | null } | null;
  names: Record<string, string>;
}

class Writer {
  readonly doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  readonly W = 210;
  readonly M = 16;
  y = 16;
  get width() { return this.W - 2 * this.M; }

  ensure(h: number) {
    if (this.y + h > 297 - 18) {
      this.doc.addPage();
      this.y = 16;
    }
  }
  text(s: string, o: { size?: number; bold?: boolean; color?: Rgb; indent?: number; gap?: number; mono?: boolean } = {}) {
    const size = o.size ?? 9.5;
    const d = this.doc;
    d.setFont(o.mono ? 'courier' : 'helvetica', o.bold ? 'bold' : 'normal');
    d.setFontSize(size);
    d.setTextColor(...(o.color ?? C.ink));
    const lh = size * 0.3528 * 1.38;
    const lines = d.splitTextToSize(pdfText(s), this.width - (o.indent ?? 0)) as string[];
    for (const line of lines) {
      this.ensure(lh);
      d.text(line, this.M + (o.indent ?? 0), this.y + lh * 0.75);
      this.y += lh;
    }
    this.y += o.gap ?? 1.2;
  }
  heading(s: string) {
    this.ensure(14);
    this.y += 3;
    this.doc.setDrawColor(...C.line);
    this.doc.setLineWidth(0.3);
    this.doc.line(this.M, this.y, this.W - this.M, this.y);
    this.y += 4;
    this.text(s, { size: 12, bold: true, color: C.navy, gap: 1.5 });
  }
  kv(k: string, v: string, color?: Rgb) {
    const d = this.doc;
    d.setFont('helvetica', 'bold');
    d.setFontSize(9);
    const kw = 42;
    const lines = (() => { d.setFont('helvetica', 'normal'); d.setFontSize(9.5); return d.splitTextToSize(pdfText(v), this.width - kw) as string[]; })();
    const lh = 9.5 * 0.3528 * 1.38;
    this.ensure(lh * Math.min(lines.length, 3));
    d.setFont('helvetica', 'bold');
    d.setFontSize(9);
    d.setTextColor(...C.muted);
    d.text(pdfText(k), this.M, this.y + lh * 0.75);
    d.setFont('helvetica', 'normal');
    d.setFontSize(9.5);
    d.setTextColor(...(color ?? C.ink));
    for (const line of lines) {
      this.ensure(lh);
      d.text(line, this.M + kw, this.y + lh * 0.75);
      this.y += lh;
    }
    this.y += 1;
  }
  box(lines: { s: string; bold?: boolean; size?: number }[], bg: Rgb, fg: Rgb) {
    const d = this.doc;
    const pad = 3.2;
    const laid = lines.map((l) => {
      d.setFont('helvetica', l.bold ? 'bold' : 'normal');
      d.setFontSize(l.size ?? 9.5);
      return { ...l, parts: d.splitTextToSize(pdfText(l.s), this.width - 2 * pad) as string[], lh: (l.size ?? 9.5) * 0.3528 * 1.38 };
    });
    const h = laid.reduce((a, l) => a + l.parts.length * l.lh + 1, 0) + 2 * pad - 1;
    this.ensure(h);
    d.setFillColor(...bg);
    d.roundedRect(this.M, this.y, this.width, h, 1.6, 1.6, 'F');
    let yy = this.y + pad;
    for (const l of laid) {
      d.setFont('helvetica', l.bold ? 'bold' : 'normal');
      d.setFontSize(l.size ?? 9.5);
      d.setTextColor(...fg);
      for (const p of l.parts) {
        d.text(p, this.M + pad, yy + l.lh * 0.75);
        yy += l.lh;
      }
      yy += 1;
    }
    this.y += h + 2.5;
  }
  table(head: string[], widths: number[], rows: { cells: string[]; color?: (Rgb | undefined)[] }[]) {
    const d = this.doc;
    const size = 8.6;
    const lh = size * 0.3528 * 1.35;
    const total = widths.reduce((a, b) => a + b, 0);
    const ws = widths.map((w) => (w / total) * this.width);
    const drawHead = () => {
      this.ensure(lh + 3);
      d.setFillColor(...C.head);
      d.rect(this.M, this.y, this.width, lh + 2.4, 'F');
      d.setFont('helvetica', 'bold');
      d.setFontSize(size);
      d.setTextColor(...C.muted);
      let x = this.M;
      head.forEach((h, i) => { d.text(pdfText(h), x + 1.6, this.y + 1.2 + lh * 0.75); x += ws[i]!; });
      this.y += lh + 2.4;
    };
    drawHead();
    for (const r of rows) {
      d.setFont('helvetica', 'normal');
      d.setFontSize(size);
      const cells = r.cells.map((c, i) => d.splitTextToSize(pdfText(c), ws[i]! - 3.2) as string[]);
      const h = Math.max(...cells.map((c) => c.length)) * lh + 2.4;
      if (this.y + h > 297 - 18) { d.addPage(); this.y = 16; drawHead(); }
      let x = this.M;
      cells.forEach((c, i) => {
        d.setTextColor(...(r.color?.[i] ?? C.ink));
        c.forEach((line, j) => d.text(line, x + 1.6, this.y + 1.2 + lh * (j + 0.75)));
        x += ws[i]!;
      });
      this.y += h;
      d.setDrawColor(...C.line);
      d.setLineWidth(0.2);
      d.line(this.M, this.y, this.W - this.M, this.y);
    }
    this.y += 2.5;
  }
}

export function cardPdf(card: DecisionCard, ctx: CardPdfContext): { filename: string; bytes: Uint8Array } {
  const w = new Writer();
  const d = card.decision;
  const name = (id: string | null) => (id ? ctx.names[id] ?? id : '—');
  const synthetic = d.farm.isSynthetic || d.labels.includes('SYNTHETIC');

  // ---- title block
  w.text('AQUA-GRID · Decision Card', { size: 9, bold: true, color: C.teal, gap: 0.5 });
  w.text(`${d.title.split(' — ')[0]} — ${d.cage?.name.split(' — ')[0] ?? d.farm.name}`, { size: 18, bold: true, gap: 0.8 });
  w.text(`${d.id} · ${d.farm.name} · created ${when(d.createdAt)} by ${name(d.createdBy)}`, { size: 9, color: C.muted, gap: 0.6 });
  w.text(`Labels: ${d.labels.join(', ') || 'none'} · Status: ${title(card.status)} · Rule set ${card.ruleSet.line} v${card.ruleSet.version} [${card.ruleSet.label}]`, { size: 9, color: C.muted, gap: 3 });
  if (synthetic) {
    w.box(
      [
        { s: 'SYNTHETIC DEMO DATA', bold: true },
        { s: 'Values exercise software pathways only. Not real farm data, not scientific thresholds.', size: 9 },
        { s: SYNTHETIC_METHOD, bold: true, size: 8.6 },
      ],
      C.demoBg,
      C.demoText,
    );
  }

  // ---- lifecycle
  w.heading('Lifecycle');
  const lc = card.lifecycle;
  w.kv('Path taken', lc.taken.map(title).join('  >  '));
  w.kv('Current state', title(lc.current), C.teal);
  w.kv('Can still follow', lc.next.length ? lc.next.map(title).join(' or ') : lc.terminal ? 'Nothing: end of this record' : '—');
  if (card.rerun.of) w.kv('Re-run of', card.rerun.of);
  if (card.rerun.by) w.kv('Re-run as', card.rerun.by);
  w.table(['State', 'At', 'By', 'Note'], [26, 26, 22, 46], card.stateHistory.map((s) => ({ cells: [title(s.status), when(s.at), name(s.actorId), s.note ?? ''] })));

  // ---- outcome
  w.heading('System outcome');
  const rec = card.options.find((o) => o.id === card.recommendation?.optionId);
  if (card.outcome === 'RECOMMEND' && rec) {
    const main = paramMain(rec);
    w.box(
      [
        { s: 'System recommendation', bold: true, size: 9 },
        { s: `${rec.label}${main ? ` · ${main}` : ''}`, bold: true, size: 13 },
        { s: card.engine.rankingNote.replace(` ${SYNTHETIC_METHOD}.`, '') + (rec.verdict?.cautions.length ? ' Feasible with an AMBER caution.' : ''), size: 9 },
        ...(card.engine.rankingNote.includes(SYNTHETIC_METHOD) ? [{ s: SYNTHETIC_METHOD, bold: true, size: 8.6 }] : []),
      ],
      [233, 245, 247],
      C.ink,
    );
  } else {
    const lines = [{ s: OUTCOME_HEAD[card.outcome] ?? card.outcome, bold: true, size: 12 }];
    if (card.outcome === 'FEASIBLE_UNRANKED') lines.push({ s: card.engine.rankingNote, bold: false, size: 9 });
    for (const r of card.engine.holdReasons) lines.push({ s: r, bold: false, size: 9 });
    if (card.noRecommendationNote) lines.push({ s: card.noRecommendationNote, bold: false, size: 9 });
    const bg: Rgb = card.outcome === 'HOLD' ? [253, 246, 230] : card.outcome === 'NO_FEASIBLE_OPTION' ? [252, 237, 235] : [225, 234, 248];
    w.box(lines, bg, card.outcome === 'HOLD' ? C.amber : card.outcome === 'NO_FEASIBLE_OPTION' ? C.red : C.blue);
  }
  w.kv('Engine outcome', card.outcome);
  if (card.engine.weightsUsed) w.kv('Weights used', Object.entries(card.engine.weightsUsed).map(([k, v]) => `${k} ${v}`).join(', '));

  // ---- options
  if (card.options.length) {
    w.heading('Options');
    const prefs = card.profile.moduleRoles.filter((r) => r.effect === 'PREFERENCE').map((r) => r.module);
    for (const o of card.options) {
      const v = o.verdict;
      const state = !v ? 'NOT EVALUATED' : !v.feasible ? 'RED · NOT FEASIBLE' : `${v.cautions.length ? 'AMBER' : 'GREEN'} · ${v.rank ? `RANK ${v.rank}` : 'FEASIBLE'}`;
      const isRec = card.recommendation?.optionId === o.id;
      w.ensure(18);
      w.text(`${o.key} · ${o.label}${isRec ? '  (recommended)' : ''}`, { size: 10.5, bold: true, color: isRec ? C.teal : C.ink, gap: 0.4 });
      w.text(state, { size: 8.6, bold: true, color: !v ? C.muted : !v.feasible ? C.red : v.cautions.length ? C.amber : C.green, gap: 0.6 });
      w.text(`Parameters: ${Object.entries(o.parameters).map(([k, x]) => `${k}=${x}`).join(', ')}${o.origin === 'REVISION' ? ' · added by revision' : ''}`, { size: 9, color: C.muted, indent: 3 });
      v?.blockingChecks.forEach((c) => w.text(checkText(c, 'RED'), { size: 9, color: C.red, indent: 3 }));
      v?.cautions.forEach((c) => w.text(checkText(c, 'AMBER'), { size: 9, color: C.amber, indent: 3 }));
      if (v) for (const [m, s] of Object.entries(v.constraintSummaries)) w.text(`${title(m)}: ${s.display}`, { size: 9, color: toneOf(s.state), indent: 3 });
      if (v) {
        for (const m of prefs) {
          const r = o.modules[m];
          if (!r) continue;
          const line = r.status === 'OK'
            ? `${Math.round(Number(r.rawValue) * 100) / 100} ${String(r.unit ?? '')}${r.synthetic === true ? ' · synthetic method' : r.methodApproved === true ? ' · approved method' : ' · info only, method not approved'}`
            : `unavailable — ${String(r.reason ?? '')}`;
          w.text(`${title(m)}: ${line}`, { size: 9, color: C.muted, indent: 3 });
        }
        if (v.combinedScore !== null) w.text(`Combined score ${v.combinedScore} (rank ${v.rank ?? '—'})`, { size: 9, color: C.muted, indent: 3 });
      } else {
        w.text('Not evaluated: the data gate stopped this decision before any check or score.', { size: 9, color: C.muted, indent: 3 });
      }
      w.y += 1.5;
    }
  }

  // ---- inputs
  w.heading('Inputs on record');
  w.table(
    ['Variable', 'Value', 'Status', 'Quality', 'Observed', 'Age', 'Critical'],
    [20, 16, 18, 18, 30, 9, 10],
    card.inputs.map((i) => ({
      cells: [i.variableCode, i.value === null ? '—' : `${i.value} ${i.unit}`, `${i.dataStatus}${i.isSynthetic ? ' · synthetic' : ''}`, i.qualityStatus, when(i.observedAt), `${Math.round(i.ageHours)} h`, card.criticalItems.usedObservationIds.includes(i.observationId) ? 'yes' : ''],
      color: [undefined, undefined, i.dataStatus === 'MEASURED' ? undefined : C.amber],
    })),
  );
  for (const f of card.criticalItems.failures) w.text(`${f.variableCode}: ${f.reasons.join(' ')}`, { size: 9, color: C.red });
  for (const a of card.criticalItems.acceptedNonMeasured) {
    w.text(`${a.variableCode} accepted as ${a.dataStatus} for ${a.feeds.toLowerCase()} (approval ${a.approvalReference ?? '—'}). Uncertainty chain: ${a.chainUncertainty.join(' > ') || '—'}`, { size: 9, color: C.amber });
  }
  if (card.criticalItems.requiresUncertaintyAcknowledgement) w.text('A human decision on this card requires an uncertainty acknowledgement.', { size: 9, color: C.muted });

  // ---- why
  w.heading('Why (from the engine trace)');
  if (card.explanation) {
    w.text(card.explanation.text, { size: 9.5 });
    w.text(`Explanation generator: ${card.explanation.generator} · trace hash ${card.explanation.traceHash}`, { size: 8, color: C.muted, mono: true });
  }
  w.text(card.expectedEffects.available ? card.expectedEffects.note : `Expected effects not shown: ${card.expectedEffects.note}`, { size: 9, color: C.muted });
  if (card.economicComparison.length) {
    w.text(`Economic comparison (${card.economicComparison[0]!.methodId}, ${card.economicComparison.some((e) => e.usedForRanking) ? 'used for ranking' : 'information only'}): ${card.economicComparison.map((e) => `${e.label} ${e.value} ${e.unit}`).join(' · ')}`, { size: 9, color: C.muted });
  }
  w.text(`Rules fired (${card.engine.rulesFired.length})`, { size: 9.5, bold: true, gap: 0.6 });
  w.table(['Rule', 'Detail'], [12, 88], card.engine.rulesFired.map((r) => ({ cells: [r.rule, r.detail] })));

  // ---- human record
  w.heading('Human decisions and follow-up');
  const opt = (id: string | null) => (id ? card.options.find((o) => o.id === id)?.label ?? id : '');
  if (!card.humanActions.length && !card.executions.length && !card.outcomes.length && !card.externalActions.length && !card.learningNotes.length) {
    w.text('No human action recorded yet.', { size: 9.5, color: C.muted });
  }
  if (card.humanActions.length) {
    w.table(['Action', 'At', 'By', 'Option', 'Reason / acknowledgements'], [22, 24, 18, 16, 40], card.humanActions.map((h) => ({
      cells: [
        title(h.type), when(h.at), name(h.actorId), opt(h.optionId),
        [h.label, h.reason, h.cautionAcknowledged ? 'AMBER caution acknowledged' : '', h.uncertaintyAcknowledged ? 'uncertainty acknowledged' : '', h.recheck && !h.recheck.feasible ? `re-check: ${h.recheck.reasons.join(' ')}` : '']
          .filter(Boolean).join(' · '),
      ],
    })));
  }
  for (const e of card.executions) w.kv(`Execution ${when(e.at)}`, `${Object.entries(e.executedParameters).map(([k, x]) => `${k}=${x}`).join(', ')} by ${name(e.actorId)}${e.deviationNote ? ` · deviation: ${e.deviationNote}` : ''}`);
  for (const o of card.outcomes) w.kv(`Outcome ${when(o.at)}`, `${o.summary} ${Object.entries(o.values).map(([k, x]) => `${k}=${x}`).join(', ')}`);
  for (const x of card.externalActions) w.kv(`External ${when(x.at)}`, `${x.action} · ${x.label} · ${x.reason}${x.posthoc ? ` · post-hoc: ${x.posthoc.note}` : ''}`, C.amber);
  for (const n of card.learningNotes) w.kv(`Learning note ${when(n.at)}`, `${n.text}${n.proposesRuleChange ? ' (proposes a rule change)' : ''}`);

  // ---- governance
  w.heading('Rule set and governance');
  w.kv('Rule set', `${card.ruleSet.line} line, version ${card.ruleSet.version} [${card.ruleSet.label}]`);
  w.kv('Module roles', card.profile.moduleRoles.map((r) => `${title(r.module)} ${r.priority.toLowerCase()} · ${r.effect.toLowerCase()}`).join('; '));
  w.kv('Capacity', `Dependency ${title(card.profile.capacityDependency).toLowerCase()} · ${card.capacity.verified ? 'verified' : 'not verified'}: ${card.capacity.reason}`);
  for (const g of [...card.governanceHistory].reverse()) {
    const ap = g.change?.approvals.map((a) => `${a.kind.replaceAll('_', ' ')}: ${a.status.replaceAll('_', ' ')}`).join(' · ');
    w.kv(`v${g.version} ${g.label}`, `${g.note}${ap ? ` (${ap})` : ''}`);
  }

  // ---- provenance + footers
  w.heading('About this document');
  w.text(`Generated ${when(ctx.generatedAt)} from the stored Decision Card record. Producing it changed nothing in AQUA-GRID.`, { size: 9, color: C.muted });
  if (ctx.auditChain) {
    w.text(ctx.auditChain.ok ? `Audit chain at generation: intact, ${ctx.auditChain.count} hash-chained events.` : `Audit chain at generation: BROKEN at event ${ctx.auditChain.brokenAtSeq}.`, { size: 9, color: ctx.auditChain.ok ? C.green : C.red });
  }
  const pages = w.doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    w.doc.setPage(i);
    w.doc.setFont('helvetica', 'normal');
    w.doc.setFontSize(7.5);
    w.doc.setTextColor(...C.muted);
    w.doc.text(pdfText(`AQUA-GRID · ${d.id}${synthetic ? ' · SYNTHETIC DEMO DATA — not real farm data' : ''}`), w.M, 297 - 9);
    w.doc.text(`Page ${i} of ${pages}`, w.W - w.M, 297 - 9, { align: 'right' });
  }
  w.doc.setProperties({ title: `AQUA-GRID Decision Card ${d.id}`, subject: d.title, creator: 'AQUA-GRID' });
  return { filename: `aqua-grid-${d.id.toLowerCase()}.pdf`, bytes: new Uint8Array(w.doc.output('arraybuffer')) };
}
