/** API entry point: `npm run dev:api` (watch) or `npm run start:api` (built bundle). */
import { buildApp } from './app.ts';
import { config } from './config.ts';

const cfg = config();
const { app, repo } = await buildApp({ dbPath: cfg.dbPath, logger: cfg.logLevel === 'silent' ? false : { level: cfg.logLevel } });
if (repo.farms().length === 0) {
  app.log.warn('Database has no farm. Run "npm run db:seed" to load the SYNTHETIC DEMO farm.');
}
await app.listen({ port: cfg.port, host: cfg.host });
app.log.info(`AQUA-GRID API on http://localhost:${cfg.port}  (database: ${cfg.dbPath})`);
