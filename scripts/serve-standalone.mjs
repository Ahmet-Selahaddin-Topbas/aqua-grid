// Serves the standalone panel (apps/web/dist-standalone/index.html) the way an artifact host does: one file under
// a strict content security policy and a sandbox without same-origin, so storage may be refused. Used by E2E.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';

const port = Number(process.env.PORT ?? 5190);
const file = new URL('../apps/web/dist-standalone/index.html', import.meta.url);
const csp = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  'font-src data:',
  'img-src data: blob:',
  "connect-src 'none'",
  'sandbox allow-scripts allow-forms',
].join('; ');

createServer((req, res) => {
  if (req.url !== '/' && !req.url?.startsWith('/?') && req.url !== '/index.html') {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': csp });
  res.end(readFileSync(file));
}).listen(port, () => console.log(`standalone panel on http://localhost:${port} (strict CSP, sandboxed)`));
