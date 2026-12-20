/**
 * Builds the files of the data export from the API's export bundle. Pure: no network, no DOM, so it is tested
 * directly. Every figure comes from the bundle; nothing here computes, ranks or rewrites a record.
 */
import { zipSync, strToU8 } from 'fflate';
import type { ExportBundle } from '../../../api/src/services/export.ts';

type Cell = string | number | boolean | null | undefined;

/** RFC 4180: quote a field when it holds a comma, quote or line break; double inner quotes. */
export function csv(header: string[], rows: Cell[][]): string {
  const cell = (v: Cell) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  return [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

export function decisionsCsv(b: ExportBundle): string {
  const header = [
    'decision_id', 'created_at', 'created_by', 'decision_type', 'cage', 'labels', 'rule_set', 'rule_set_label', 'engine_outcome',
    'recommended_option', 'status', 'human_actions', 'chosen_option', 'executions', 'outcomes', 'external_actions', 'rerun_of', 'rerun_by',
    'audit_trace_hash',
  ];
  const rows = b.decisions.map(({ card: c }) => {
    const label = (id: unknown) => c.options.find((o) => o.id === id)?.label ?? (id === null || id === undefined ? '' : String(id));
    const chosen = [...c.humanActions].reverse().find((h) => h.optionId);
    return [
      c.decision.id, c.decision.createdAt, c.decision.createdBy, c.decision.decisionType, c.decision.cage?.name ?? '', c.decision.labels.join(' '),
      `${c.ruleSet.line} v${c.ruleSet.version}`, c.ruleSet.label, c.outcome, c.recommendation?.label ?? '', c.status,
      c.humanActions.map((h) => `${h.type} ${h.at} by ${h.actorId}${h.label ? ` (${h.label})` : ''}`).join('; '),
      chosen ? label(chosen.optionId) : '', c.executions.length, c.outcomes.length, c.externalActions.length, c.rerun.of ?? '', c.rerun.by ?? '',
      c.explanation?.traceHash ?? '',
    ];
  });
  return csv(header, rows);
}

export function observationsCsv(b: ExportBundle): string {
  const header = [
    'observation_id', 'cage_id', 'variable_code', 'value', 'unit', 'observed_at', 'recorded_at', 'source_id', 'data_status', 'quality_status',
    'is_synthetic', 'supersedes_id', 'superseded_by', 'derivation',
  ];
  const supersededBy = new Map(b.observations.filter((o) => o.supersedesId).map((o) => [o.supersedesId!, o.id]));
  const rows = [...b.observations]
    .sort((x, y) => x.observedAt.localeCompare(y.observedAt) || x.id.localeCompare(y.id))
    .map((o) => [
      o.id, o.cageId ?? '', o.variableCode, o.value, o.unit, o.observedAt, o.recordedAt, o.sourceId, o.dataStatus, o.qualityStatus, o.isSynthetic,
      o.supersedesId ?? '', supersededBy.get(o.id) ?? '', o.derivation ? JSON.stringify(o.derivation) : '',
    ]);
  return csv(header, rows);
}

/** A dependency-free Node script that re-checks audit-trail.json with the published hash rule. */
export const VERIFY_SCRIPT = `// Re-verifies the AQUA-GRID audit chain in audit-trail.json without any AQUA-GRID code.
// Usage: node verify-audit.mjs [audit-trail.json]
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const file = process.argv[2] ?? new URL('./audit-trail.json', import.meta.url);
const { events } = JSON.parse(readFileSync(file, 'utf8'));
let prev = 'GENESIS';
for (const e of events) {
  const body = JSON.stringify({ at: e.at, actorId: e.actorId, entity: e.entity, entityId: e.entityId, event: e.event, payload: e.payload });
  const hash = createHash('sha256').update(prev + body).digest('hex');
  if (e.prevHash !== prev || e.hash !== hash) {
    console.log(\`BROKEN at event \${e.seq} (\${e.event} on \${e.entity} \${e.entityId})\`);
    process.exit(1);
  }
  prev = e.hash;
}
console.log(\`INTACT: \${events.length} events, last hash \${prev}\`);
`;

export function readme(b: ExportBundle, withDatabase: boolean): string {
  const v = b.audit.verification;
  return [
    `AQUA-GRID data export (${b.format})`,
    `Farm: ${b.farm.name} (${b.farm.id})`,
    `Generated: ${b.generatedAt}`,
    '',
    ...(b.notice ? [b.notice, ''] : []),
    'Files',
    `  decisions.csv          one row per decision (${b.decisions.length}): outcome, status, human actions, rule set`,
    `  observations.csv       every observation (${b.observations.length}), corrections and superseded values included`,
    `  audit-trail.json       the whole hash-chained audit trail (${b.audit.events.length} events) and the hash rule`,
    '  verify-audit.mjs       re-checks the audit chain with Node.js alone: node verify-audit.mjs',
    '  aqua-grid-export.json  everything above plus the full Decision Card of each decision, rule sets,',
    '                         rule changes, role assignments and reference values',
    ...(withDatabase ? ['  database.sqlite        the panel\'s database file at the moment of export (opens in any SQLite tool)'] : []),
    '',
    `Audit chain at export: ${v.ok ? `INTACT, ${v.count} events` : `BROKEN at event ${v.brokenAtSeq}`}`,
    `Hash rule: ${b.audit.hashRule}`,
    '',
    'This export is a copy of the records. Changing it does not change AQUA-GRID, and any edit to an audit',
    'event makes verify-audit.mjs report the chain as broken from that event on.',
    '',
  ].join('\r\n');
}

export function exportFiles(b: ExportBundle, database?: Uint8Array): Record<string, Uint8Array> {
  const files: Record<string, Uint8Array> = {
    'README.txt': strToU8(readme(b, !!database)),
    'decisions.csv': strToU8(decisionsCsv(b)),
    'observations.csv': strToU8(observationsCsv(b)),
    'audit-trail.json': strToU8(JSON.stringify(b.audit, null, 2)),
    'verify-audit.mjs': strToU8(VERIFY_SCRIPT),
    'aqua-grid-export.json': strToU8(JSON.stringify(b, null, 2)),
  };
  if (database) files['database.sqlite'] = database;
  return files;
}

/** Zip under one folder named after the farm and date, so unpacking never scatters files. */
export function exportZip(b: ExportBundle, database?: Uint8Array): { filename: string; bytes: Uint8Array } {
  const stem = `aqua-grid-export-${b.farm.id.toLowerCase()}-${b.generatedAt.slice(0, 10)}`;
  const files = exportFiles(b, database);
  const tree = { [stem]: Object.fromEntries(Object.entries(files).map(([n, d]) => [n, d])) };
  return { filename: `${stem}.zip`, bytes: zipSync(tree, { level: 6, mtime: new Date(b.generatedAt) }) };
}
