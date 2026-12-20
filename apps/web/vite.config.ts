import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

const api = process.env.AQUA_GRID_API_URL ?? 'http://localhost:4000';

/**
 * Two builds of the same UI:
 * - default: talks to the REST API (/api proxied to :4000) → dist/
 * - `--mode standalone`: the API, engine and SQLite (sql.js) run in the page, and everything (scripts, styles, fonts)
 *   is inlined into one index.html that can be hosted anywhere or opened from disk → dist-standalone/index.html
 */
/** Standalone page: no manifest (no service worker either), icon inlined so the single file needs nothing else. */
const standaloneHtml = {
  name: 'aqua-grid-standalone-html',
  transformIndexHtml(html: string) {
    const icon = `data:image/png;base64,${readFileSync(new URL('./public/icon.png', import.meta.url)).toString('base64')}`;
    return html.replace(/\s*<link rel="manifest"[^>]*>/, '').replace('href="/icon.png"', `href="${icon}"`);
  },
};

export default defineConfig(({ mode }) => {
  const standalone = mode === 'standalone';
  return {
    plugins: standalone ? [react(), viteSingleFile(), standaloneHtml] : [react()],
    base: standalone ? './' : '/',
    // jsPDF's optional HTML/SVG renderers are never used (see src/export/no-optional.ts).
    resolve: {
      alias: Object.fromEntries(['html2canvas', 'dompurify', 'canvg'].map((m) => [m, fileURLToPath(new URL('./src/export/no-optional.ts', import.meta.url))])),
    },
    define: { 'import.meta.env.VITE_STANDALONE': JSON.stringify(standalone ? '1' : '0') },
    server: { port: 5173, strictPort: true, proxy: { '/api': api } },
    preview: { port: 5173, strictPort: true, proxy: { '/api': api } },
    publicDir: standalone ? false : 'public',
    build: {
      outDir: standalone ? 'dist-standalone' : 'dist',
      emptyOutDir: true,
      chunkSizeWarningLimit: 4000,
    },
  };
});
