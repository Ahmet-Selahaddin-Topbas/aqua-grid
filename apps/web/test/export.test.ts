/**
 * Data export and Decision Card PDF, built from the standalone (sql.js) runtime as the browser panel does:
 * the zip holds every file, the audit chain re-verifies with the shipped Node script and nothing else, and every
 * seeded card renders to a PDF.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import initSqlJs from 'sql.js/dist/sql-asm-memory-growth.js';
import { applyMigrations } from '../../api/src/db/sql.ts';
import { Repo, seedRegistry } from '../../api/src/db/repo.ts';
import { buildRoutes, buildServices, dispatch } from '../../api/src/routes.ts';
import type { ExportBundle } from '../../api/src/services/export.ts';
import { seedDemo, DEMO } from '../../api/src/seed/demo.ts';
import { BrowserDb } from '../src/standalone/browser-db.ts';
import { csv, exportZip } from '../src/export/files.ts';
import { cardPdf, pdfText } from '../src/export/card-pdf.ts';
import type { DecisionCard } from '../src/api.ts';

const sql = (f: string) => readFileSync(new URL(`../../../database/migrations/${f}`, import.meta.url), 'utf8');

async function runtime() {
  const SQL = await initSqlJs();
  const db = new BrowserDb(new SQL.Database());
  applyMigrations(db, [
    { name: '001_init.sql', sql: sql('001_init.sql') },
    { name: '002_rerun_link.sql', sql: sql('002_rerun_link.sql') },
  ]);
  const repo = new Repo(db);
  seedRegistry(repo);
  seedDemo(repo);
  const routes = buildRoutes(buildServices(repo), { llmExplanationEnabled: false });
  const get = <T,>(url: string) => dispatch(routes, repo, { method: 'GET', url }).body as T;
  return { db, get };
}

describe('Data export (standalone runtime)', () => {
  it('zips every file under one folder; CSV rows match the records; the chain re-verifies with the shipped script', async () => {
    const { db, get } = await runtime();
    const bundle = get<ExportBundle>(`/api/farms/${DEMO.farmId}/export`);
    const { filename, bytes } = exportZip(bundle, db.export());
    expect(filename).toMatch(/^aqua-grid-export-.+\.zip$/);

    const files = unzipSync(bytes);
    const stem = filename.replace(/\.zip$/, '');
    expect(Object.keys(files).filter((k) => !k.endsWith('/')).map((k) => k.replace(`${stem}/`, '')).sort()).toEqual(
      ['README.txt', 'aqua-grid-export.json', 'audit-trail.json', 'database.sqlite', 'decisions.csv', 'observations.csv', 'verify-audit.mjs'],
    );
    const text = (n: string) => strFromU8(files[`${stem}/${n}`]!);
    expect(text('decisions.csv').trim().split('\r\n')).toHaveLength(bundle.decisions.length + 1);
    expect(text('observations.csv').trim().split('\r\n')).toHaveLength(bundle.observations.length + 1);
    expect(text('README.txt')).toContain('NOT APPROVED FOR PRODUCTION');
    expect(strFromU8(files[`${stem}/database.sqlite`]!.subarray(0, 15))).toBe('SQLite format 3');

    const dir = mkdtempSync(join(tmpdir(), 'aqua-export-'));
    writeFileSync(join(dir, 'verify-audit.mjs'), text('verify-audit.mjs'));
    writeFileSync(join(dir, 'audit-trail.json'), text('audit-trail.json'));
    expect(execFileSync(process.execPath, [join(dir, 'verify-audit.mjs')], { encoding: 'utf8' })).toMatch(/^INTACT: \d+ events/);

    const audit = JSON.parse(text('audit-trail.json'));
    audit.events[2].actorId = 'U-SOMEONE-ELSE';
    writeFileSync(join(dir, 'tampered.json'), JSON.stringify(audit));
    let out = '';
    try {
      execFileSync(process.execPath, [join(dir, 'verify-audit.mjs'), join(dir, 'tampered.json')], { encoding: 'utf8' });
    } catch (err) {
      out = String((err as { stdout: string }).stdout);
    }
    expect(out).toContain(`BROKEN at event ${audit.events[2].seq}`);
  });

  it('CSV quoting follows RFC 4180', () => {
    expect(csv(['a', 'b'], [['x, y', 'say "hi"'], [null, 3]])).toBe('a,b\r\n"x, y","say ""hi"""\r\n,3\r\n');
  });
});

describe('Decision Card PDF', () => {
  it('renders every seeded card (each outcome) to a PDF and keeps text inside the standard fonts', async () => {
    const { get } = await runtime();
    const rows = get<{ id: string }[]>(`/api/decisions?farmId=${DEMO.farmId}`);
    const outcomes = new Set<string>();
    for (const r of rows) {
      const card = get<DecisionCard>(`/api/decisions/${r.id}`);
      outcomes.add(card.outcome);
      const { filename, bytes } = cardPdf(card, { generatedAt: '2026-12-20T10:00:00Z', auditChain: { ok: true, count: 70, brokenAtSeq: null }, names: {} });
      expect(filename).toBe(`aqua-grid-${r.id.toLowerCase()}.pdf`);
      expect(strFromU8(bytes.subarray(0, 5))).toBe('%PDF-');
      expect(bytes.length).toBeGreaterThan(3000);
    }
    expect([...outcomes].sort()).toEqual(['FEASIBLE_UNRANKED', 'HOLD', 'RECOMMEND']);
    expect(pdfText('DO ≥ 5 → ok · 18 °C — ı')).toBe('DO >= 5 -> ok · 18 °C — i');
  });
});
