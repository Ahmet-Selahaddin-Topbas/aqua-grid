<p align="center"><img src="docs/assets/aqua-grid-logo.png" alt="AQUA-GRID" width="420"></p>

# AQUA-GRID — decision support for sea-cage aquaculture

AQUA-GRID is a research prototype of a decision-support system for open-sea fish farms. It is designed to help a farm make operational decisions that stay inside environmental limits, are explained step by step, and are always taken by a person — even when part of the data is missing. It is meant to work on the data a farm already has, without new hardware. Today it runs only on a synthetic demo farm.

A farmer should not have to choose between the environment and the economy. Feed the fish do not eat costs money and adds nitrogen to the seabed; feeding well fixes both. AQUA-GRID is built to find decisions of that kind and to show why they are good.

> **Status.** The software is implemented and tested (119 unit/integration tests, 9 browser tests). It is **not scientifically validated, not tested with field data and not ready for operational use.** It starts with a **SYNTHETIC DEMO** farm; every threshold, score and load in it is synthetic and only exercises software pathways.

| | |
| --- | --- |
| **Origin** | EU Climate Ideathon 2026 — Mersin local final, 3rd place of 8 teams, team FourLeaf ([verification](https://euclimateideathon.com/dogrula/EUCI-E3EW-D6HK)) |
| **Project record** | [docs/PROJECT_RECORD.md](docs/PROJECT_RECORD.md) — where it came from, how it works, what is validated and what is not |
| **Try it** | Live panel (after public release): `https://ahmet-selahaddin-topbas.github.io/aqua-grid/` — runs entirely in your browser with synthetic demo data; nothing is sent anywhere |
| **Part of** | TOPBASCH Systems Lab · TB-R02 |

<p align="center"><img src="docs/assets/panel-decision-card.png" alt="Decision Card in the AQUA-GRID panel (synthetic demo data)" width="900"></p>

**How a decision works.** The operator enters the options (for example three feeding rations). AQUA-GRID checks the data, applies environmental and quality limits first (GREEN / AMBER / RED — a RED option can never be recommended), compares the remaining options only with approved methods, and shows the result on a Decision Card. The operator approves, revises, rejects or chooses — always with a reason. Everything is kept in the append-only **Decision Library**. Each audit event carries a hash of the one before it, so a change to a stored event can be detected; this is an integrity check, not an absolute guarantee against someone with direct access to the database.

**Binding design sources.** Architecture Review v0.3.3 and Governance Decision Memo v0.4 (summarised in [docs/IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md)).

## Standalone panel (no installation)

The same panel also runs entirely in the browser: the route table, engine, governance rules, SQLite schema and append-only triggers are the same code, on sql.js (SQLite compiled to JavaScript). It builds into **one self-contained HTML file**:

```powershell
npm run build:standalone      # → apps/web/dist-standalone/index.html
```

- Open that file in a browser, or host it anywhere.
- Data stays in that browser (localStorage). *Reset demo data* in the sidebar rebuilds the SYNTHETIC DEMO farm.
- Nothing is shared between viewers. For a shared, multi-user installation, use the API + web app below.
- The workflow [`.github/workflows/pages.yml`](.github/workflows/pages.yml) builds this file and publishes it with GitHub Pages. It runs only when started by hand.

## Requirements

- **Node.js 22.13 or newer** (Node 24 LTS also works). The built-in `node:sqlite` module is used, so no native build tools are needed on Windows.
- npm 10+.
- No API keys, no external service, no Docker.

Check your versions in PowerShell:

```powershell
node --version
npm --version
```

## Quick start — Windows PowerShell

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

- OpenAPI 3.1: `http://localhost:4000/api/openapi.json` (live) or [`docs/openapi.json`](docs/openapi.json).
- Regenerate the file with `npm run docs:openapi`.
- Readable summary: [`docs/API.md`](docs/API.md).

### Database commands

| Command | What it does |
| --- | --- |
| `npm run db:migrate` | Create or upgrade the schema only |
| `npm run db:seed` | Add the SYNTHETIC DEMO farm to an empty database |
| `npm run db:reset` | Delete the database file, migrate, seed (fresh DEMO) |

The database file is `./data/aqua-grid.db` by default (`AQUA_GRID_DB_PATH`). DEMO observations are timestamped relative to the moment you seed, so run `npm run db:reset` to refresh them.

## What to try in the DEMO

| Cage | Scenario | Engine outcome |
| --- | --- | --- |
| Cage A | three rations: RED / AMBER / GREEN | **RECOMMEND** (AMBER caution and uncertainty acknowledgements required). Environment shows **· PARTIAL** because carrying capacity is applicable but not available. |
| Cage B | dissolved oxygen missing | **HOLD**. Use *Add DO reading* in the action queue, then *Re-run with current data* (a new linked decision; the held one is never edited). An external action can also be recorded. |
| Cage C | low dissolved oxygen | **NO_FEASIBLE_OPTION** |
| Cage D | options without a Production value | **FEASIBLE_UNRANKED** (choose without ranking, or close) |

- **MICROPLASTIC_QUALITY:** pick it in the Workspace, select the DEMO water sample, and get **ASSESSMENT_RECORDED**. There is no threshold and no regulatory consequence.
- **MARINE_CAPACITY_NP / VALUE_CREATION:** these are **DESIGNED** and refuse to run (R0).
- **TEST rule-set line:** select it in the Workspace to see two-module ranking with TEST-only 50/50 weights.
- **Demo users:** six users cover the six roles. Switch user with *Acting as* in the sidebar. For example, a Manager cannot approve a decision, and only the Data Steward can give the TR-16 approval.
- **Governance:** on a DEMO/TEST line, accepting an ESTIMATED input for preference still needs the Data Steward's approval. Only the PRODUCTION approvals (scientific validation, independent approval) are waived.

## Exporting data

The export is a **raw, complete copy of one farm's records** for the farm itself or a reviewer it chooses. It is not anonymised and is not the anonymised data-sharing for researchers or authorities described in the project record; that layer is designed but not built.

- **Data package:** *Audit trail* → **Download data (.zip)**. One folder with `decisions.csv`, `observations.csv` (corrections and superseded values included), `audit-trail.json` (every event with its hash and the hash rule), `verify-audit.mjs`, `aqua-grid-export.json` (all of it plus every full Decision Card, rule sets, rule changes, role assignments), and in the standalone panel `database.sqlite`. Anyone can re-check the audit chain without AQUA-GRID: `node verify-audit.mjs`.
- **Decision Card PDF:** open a decision → **Download PDF**. Written from the stored card record (lifecycle, outcome, options and checks, inputs, engine trace and rules fired, human actions, rule set and governance), with the synthetic label on every page.
- Both only read: exporting writes nothing, not even an audit event. API: `GET /api/farms/{id}/export`.
- Inside a Claude artifact the browser asks you to confirm each file (the page uses the platform's download permission); elsewhere it is an ordinary download.

## Repository layout

```
apps/
  api/        Fastify REST API, services, SQLite repository, DEMO seed, CLI, API tests
  web/        React + Vite PWA in the approved panel design (8 screens), UI component tests
packages/
  domain/          enums, types, Zod contracts, baseline registry (Arch v0.3.3 §1.3/§3.0/§4.3)
  validation/      six-check validation gate, critical-item policy, DERIVED provenance (TR-16)
  decision-engine/ pure deterministic engine R0–R15, R6a–R6f, template explanation
  governance/      approval matrix, independence rules, change classification
  modules/         stated formulas (FCR, Headroom, ΔV), method registry, module assessments
database/migrations/   001 schema + append-only triggers, 002 re-run link
e2e/                   Playwright end-to-end tests (playwright.config.ts)
docs/              ADR, status, open requirements, test report, API, data model
scripts/           build-api.mjs, dev.mjs
```

## Documentation

- [`docs/PROJECT_RECORD.md`](docs/PROJECT_RECORD.md): project history, architecture, capability and validation matrix, limits.
- [`AI_USE.md`](AI_USE.md): how AI tools were used and who did what.
- [`docs/IMPLEMENTATION_STATUS.md`](docs/IMPLEMENTATION_STATUS.md): what is implemented, validated, approved.
- [`docs/OPEN_REQUIREMENTS.md`](docs/OPEN_REQUIREMENTS.md): what is blocked and why.
- [`docs/TEST_REPORT.md`](docs/TEST_REPORT.md): real command output.
- [`docs/API.md`](docs/API.md) and [`docs/openapi.json`](docs/openapi.json): REST endpoints.
- [`docs/DATA_MODEL.md`](docs/DATA_MODEL.md): tables, append-only rules, supporting tables.
- [`docs/ADR-001-TECHNOLOGY-STACK.md`](docs/ADR-001-TECHNOLOGY-STACK.md): stack decision.

## Troubleshooting (Windows)

- **`node:sqlite` not found / `ERR_UNKNOWN_BUILTIN_MODULE`.** Node is older than 22.13. Install the current Node LTS.
- **Port already in use.** Set `AQUA_GRID_API_PORT` in `.env`. If you change the API port, also run `$env:AQUA_GRID_API_URL="http://localhost:<port>"` in the same PowerShell window before `npm run dev:web`.
- **Scripts blocked by execution policy.** Use `npm.cmd run dev`, or run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once.
- **"Database has no farm".** Run `npm run db:reset`.

## License and citation

**License: not yet decided.** The license will be chosen before public release, once the FourLeaf team's contributions and the rights to the AQUA-GRID name and logo are settled. Until then, no license is granted. Bundled fonts are under the SIL Open Font License 1.1 (full texts in [`licenses/`](licenses/); see [NOTICE](NOTICE)). To cite this project, see [CITATION.cff](CITATION.cff).
