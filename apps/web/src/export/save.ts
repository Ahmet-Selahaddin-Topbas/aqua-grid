/**
 * Hands a generated file to the viewer. Inside a Claude artifact the page may not download by itself, so it asks
 * the platform's `downloads` capability (the viewer confirms the file). Anywhere else — the REST-backed panel, or
 * the single HTML file opened from disk — it uses an ordinary browser download.
 */
interface DownloadsNs {
  save(req: { filename: string; data: Blob | ArrayBuffer | ArrayBufferView | string }): Promise<{ status: string }>;
}
interface ClaudeHost {
  use(name: 'downloads'): Promise<DownloadsNs | null>;
}

export type SaveOutcome = { ok: true } | { ok: false; message: string };

const MIME: Record<string, string> = { zip: 'application/zip', pdf: 'application/pdf', csv: 'text/csv', json: 'application/json' };

function browserDownload(filename: string, data: Uint8Array): void {
  const ext = filename.split('.').pop() ?? '';
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type: MIME[ext] ?? 'application/octet-stream' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export async function saveFile(filename: string, data: Uint8Array): Promise<SaveOutcome> {
  const host = (globalThis as { claude?: ClaudeHost }).claude;
  if (host && typeof host.use === 'function') {
    const downloads = await host.use('downloads');
    if (downloads) {
      try {
        await downloads.save({ filename, data: new Blob([data as BlobPart]) });
        return { ok: true };
      } catch (err) {
        const code = (err as { code?: string }).code;
        if (code === 'declined') return { ok: false, message: 'Download cancelled.' };
        if (code === 'rate_limited') return { ok: false, message: 'Another download is waiting for confirmation. Try again in a moment.' };
        if (code === 'host_unavailable') return { ok: false, message: 'This app cannot save files. Open the panel in a browser or on a computer to download.' };
        return { ok: false, message: `Download not available here (${code ?? 'unknown reason'}).` };
      }
    }
    return { ok: false, message: 'Downloads are not available in this view of the panel.' };
  }
  try {
    browserDownload(filename, data);
    return { ok: true };
  } catch (err) {
    return { ok: false, message: `Download failed: ${(err as Error).message}` };
  }
}
