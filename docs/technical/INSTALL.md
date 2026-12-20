# Running, testing and exporting

Everything needed to run AQUA-GRID on your own computer, check it, and get data out of it. For what the project is, start with the [README](../../README.md).

## Requirements

- **Node.js 22.13 or newer** (Node 24 LTS also works). The built-in `node:sqlite` module is used, so no native build tools are needed on Windows.
- npm 10+.
- No API keys, no external service, no Docker.

Check your versions in PowerShell:

```powershell
node --version
npm --version
```

## Quick start (Windows PowerShell; the same commands work in any shell)

```powershell
# 1. Clone (or unzip), then open PowerShell in the project folder
git clone https://github.com/Ahmet-Selahaddin-Topbas/aqua-grid.git
cd aqua-grid

# 2. Optional: copy the example settings (no secrets inside)
Copy-Item .env.example .env

# 3. Install dependencies and create a fresh database with the SYNTHETIC DEMO farm
npm install
npm run db:reset

# 4. Start the API (port 4000) and the web app (port 5173) together
npm run dev
```

Then open **http://localhost:5173**. Pick an acting user under *Acting as* at the bottom of the sidebar, for example **Demo Operator**.

- API: http://localhost:4000/api/health
- Stop with `Ctrl+C`.

### Run the two parts in separate windows (alternative)

```powershell
# window 1
npm run dev:api
# window 2
npm run dev:web
```

### Production-style local run (built bundles)

```powershell
npm run build
npm run start:api     # window 1 — serves the API from apps/api/dist
npm run start:web     # window 2 — serves the built PWA on http://localhost:5173 (proxies /api to :4000)
```

### Quality gates

```powershell
npm run typecheck
npm run lint
npm test              # unit, validation, engine, human-action, governance, audit, API, UI component tests
npm run build
npm run check         # all four, in order
```

### End-to-end tests (Playwright)

```powershell
npm run e2e:install   # once: downloads Playwright's Chromium
npm run test:e2e      # starts its own API (:4100, fresh DEMO database) and web app (:5180)
```

To use an installed Chrome or Edge instead of downloading Chromium:

```powershell
$env:AQUA_GRID_E2E_BROWSER="C:\Program Files\Google\Chrome\Application\chrome.exe"
npm run test:e2e
```

Run the same E2E suite against the standalone file, under a strict content security policy and a storage-less sandbox:

```powershell
npm run build:standalone
npm run test:e2e:standalone
```

### API documentation

- OpenAPI 3.1: `http://localhost:4000/api/openapi.json` (live) or [`openapi.json`](openapi.json).
- Regenerate the file with `npm run docs:openapi`.
- Readable summary: [`API.md`](API.md).

### Database commands

| Command | What it does |
| --- | --- |
| `npm run db:migrate` | Create or upgrade the schema only |
| `npm run db:seed` | Add the SYNTHETIC DEMO farm to an empty database |
| `npm run db:reset` | Delete the database file, migrate, seed (fresh DEMO) |

The database file is `./data/aqua-grid.db` by default (`AQUA_GRID_DB_PATH`). DEMO observations are timestamped relative to the moment you seed, so run `npm run db:reset` to refresh them.

## The single-file panel

The panel also runs entirely in the browser: the route table, engine, governance rules, SQLite schema and append-only triggers are the same code, on sql.js (SQLite compiled to JavaScript). It builds into one self-contained HTML file:

```powershell
npm run build:standalone      # → apps/web/dist-standalone/index.html
```

The copy at [`docs/index.html`](../index.html) is this file. The test workflow rebuilds it on every push and fails if the committed copy differs from what the source produces. Data stays in the viewer's browser (localStorage); *Reset demo data* in the sidebar rebuilds the synthetic demo farm.

## Exporting data

The export is a **raw, complete copy of one farm's records** for the farm itself or a reviewer it chooses. It is not anonymised and is not the anonymised data-sharing for researchers or authorities described in the project record; that layer is designed but not built.

- **Data package:** *Audit trail* → **Download data (.zip)**. One folder with `decisions.csv`, `observations.csv` (corrections and superseded values included), `audit-trail.json` (every event with its hash and the hash rule), `verify-audit.mjs`, `aqua-grid-export.json` (all of it plus every full Decision Card, rule sets, rule changes, role assignments), and in the standalone panel `database.sqlite`. Anyone can re-check the audit chain without AQUA-GRID: `node verify-audit.mjs`.
- **Decision Card PDF:** open a decision → **Download PDF**. Written from the stored card record (lifecycle, outcome, options and checks, inputs, engine trace and rules fired, human actions, rule set and governance), with the synthetic label on every page.
- Both only read: exporting writes nothing, not even an audit event. API: `GET /api/farms/{id}/export`.
- Inside a Claude artifact the browser asks you to confirm each file (the page uses the platform's download permission); elsewhere it is an ordinary download.

## Troubleshooting (Windows)

- **`node:sqlite` not found / `ERR_UNKNOWN_BUILTIN_MODULE`.** Node is older than 22.13. Install the current Node LTS.
- **Port already in use.** Set `AQUA_GRID_API_PORT` in `.env`. If you change the API port, also run `$env:AQUA_GRID_API_URL="http://localhost:<port>"` in the same PowerShell window before `npm run dev:web`.
- **Scripts blocked by execution policy.** Use `npm.cmd run dev`, or run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once.
- **"Database has no farm".** Run `npm run db:reset`.
