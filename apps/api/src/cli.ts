/** Database CLI: migrate | seed | reset. Works the same in PowerShell and bash. */
import { existsSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { Db, migrate, quietSqliteWarning } from './db/database.ts';
import { Repo, seedRegistry } from './db/repo.ts';
import { config } from './config.ts';
import { seedDemo } from './seed/demo.ts';
import { openApiDocument } from './openapi.ts';
import { writeFileSync } from 'node:fs';

quietSqliteWarning();
const cmd = process.argv[2];
const cfg = config();
const path = resolve(cfg.dbPath);

function open() {
  const db = new Db(path);
  const applied = migrate(db);
  const repo = new Repo(db);
  seedRegistry(repo);
  return { db, repo, applied };
}

if (cmd === 'openapi') {
  writeFileSync(resolve('docs/technical/openapi.json'), JSON.stringify(openApiDocument(), null, 2) + '\n');
  console.log('Wrote docs/technical/openapi.json');
  process.exit(0);
}
if (cmd === 'reset') {
  for (const f of [path, `${path}-wal`, `${path}-shm`]) if (existsSync(f)) rmSync(f);
  console.log(`Removed ${path}`);
}
if (cmd === 'migrate' || cmd === 'seed' || cmd === 'reset') {
  const { db, repo, applied } = open();
  console.log(applied.length ? `Applied migrations: ${applied.join(', ')}` : 'Migrations up to date.');
  if (cmd === 'seed' || cmd === 'reset') {
    const r = seedDemo(repo);
    console.log(`Seeded SYNTHETIC DEMO farm ${r.farmId}. All data is synthetic and labelled DEMO.`);
  }
  const chain = repo.verifyAuditChain();
  console.log(`Audit chain: ${chain.ok ? 'OK' : `BROKEN at ${chain.brokenAtSeq}`} (${chain.count} events)`);
  db.close();
} else {
  console.error('Usage: tsx apps/api/src/cli.ts <migrate|seed|reset|openapi>');
  process.exit(1);
}
