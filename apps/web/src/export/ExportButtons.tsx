/** The two export actions: the farm's data package (.zip) and one Decision Card as PDF. Both only read. */
import { useState } from 'react';
import { api, STANDALONE, type DecisionCard, type Farm, type User } from '../api.ts';
import type { ExportBundle } from '../../../api/src/services/export.ts';
import { saveFile } from './save.ts';

type Phase = { kind: 'idle' } | { kind: 'busy' } | { kind: 'done'; text: string } | { kind: 'error'; text: string };

function useExport(run: () => Promise<{ filename: string; bytes: Uint8Array }>) {
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const start = async () => {
    setPhase({ kind: 'busy' });
    try {
      const { filename, bytes } = await run();
      const r = await saveFile(filename, bytes);
      setPhase(r.ok ? { kind: 'done', text: `Downloaded ${filename}` } : { kind: 'error', text: r.message });
    } catch (err) {
      setPhase({ kind: 'error', text: `Export failed: ${(err as Error).message}` });
    }
  };
  return { phase, start };
}

function Status({ phase }: { phase: Phase }) {
  if (phase.kind !== 'done' && phase.kind !== 'error') return null;
  return (
    <span role="status" className={`small ${phase.kind === 'error' ? 'tone-red' : 'muted'}`}>
      {phase.text}
    </span>
  );
}

export function DataExportButton({ farm }: { farm: Farm }) {
  const { phase, start } = useExport(async () => {
    const [{ exportZip }, bundle] = await Promise.all([import('./files.ts'), api.get<ExportBundle>(`/api/farms/${farm.id}/export`)]);
    const database = STANDALONE ? await (await import('../standalone/server.ts')).databaseBytes() : undefined;
    return exportZip(bundle, database);
  });
  return (
    <span className="hstack">
      <Status phase={phase} />
      <button type="button" className="btn primary" disabled={phase.kind === 'busy'} onClick={start}>
        {phase.kind === 'busy' ? 'Preparing…' : 'Download data (.zip)'}
      </button>
    </span>
  );
}

export function CardPdfButton({ card, users }: { card: DecisionCard; users: User[] }) {
  const { phase, start } = useExport(async () => {
    const [{ cardPdf }, chain] = await Promise.all([
      import('./card-pdf.ts'),
      api.get<{ ok: boolean; brokenAtSeq: number | null; count: number }>('/api/audit/verify'),
    ]);
    return cardPdf(card, {
      generatedAt: new Date().toISOString(),
      auditChain: chain,
      names: Object.fromEntries(users.map((u) => [u.id, u.name])),
    });
  });
  return (
    <span className="hstack">
      <Status phase={phase} />
      <button type="button" className="btn ghost sm" disabled={phase.kind === 'busy'} onClick={start}>
        {phase.kind === 'busy' ? 'Preparing…' : 'Download PDF'}
      </button>
    </span>
  );
}
