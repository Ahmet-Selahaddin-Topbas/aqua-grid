// Bundles the API (TypeScript workspaces included) into apps/api/dist with esbuild.
import { build } from 'esbuild';
import { cpSync, mkdirSync } from 'node:fs';

await build({
  entryPoints: { server: 'apps/api/src/server.ts', cli: 'apps/api/src/cli.ts' },
  outdir: 'apps/api/dist',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  packages: 'bundle',
  external: ['node:*'],
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  logLevel: 'info',
});
mkdirSync('apps/api/dist/migrations', { recursive: true });
cpSync('database/migrations', 'apps/api/dist/migrations', { recursive: true });
console.log('API bundle written to apps/api/dist');
