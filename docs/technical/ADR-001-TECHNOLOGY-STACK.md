# ADR-001 — Technology stack

- **Status:** Accepted for the MVP
- **Date:** 2026-12-01
- **Context:** greenfield build. No Feeding engine and no microplastic model existed to reuse (confirmed by the project owner).

## Decision

| Concern | Choice | Reason |
| --- | --- | --- |
| Language | TypeScript 5.9 (strict, `noUncheckedIndexedAccess`) | One language for engine, API and UI; types follow the domain model end to end. TS 5.9 is pinned because typescript-eslint 8 does not yet support TS 7. |
| Layout | npm workspaces, modular monolith | `packages/*` hold pure logic (domain, validation, decision-engine, governance, modules) with no I/O; `apps/*` hold the API and the UI. Logic is testable without a server. |
| API | Fastify 5 + Zod 4 | Small, fast, good error hooks. Zod validates every request body at the boundary. |
| Database | SQLite through Node's built-in `node:sqlite` (`DatabaseSync`) | No native module, so `npm install` works on Windows without build tools. Synchronous calls fit a single-site MVP. A typed repository (`apps/api/src/db/repo.ts`) is the only place that writes SQL, so PostgreSQL can replace it later. |
| Append-only | SQLite `BEFORE UPDATE/DELETE` triggers + SHA-256 hash-chained `audit_event` | Immutability is enforced by the database, not only by application code. |
| UI | React 19 + Vite 8, PWA (manifest + service worker) | Works on a laptop or tablet at the cage side. The service worker caches only the app shell and never caches `/api`, so decisions always use live data. |
| Tests | Vitest 5 + fast-check (property tests) + Testing Library (jsdom); Playwright for E2E | One runner for unit, property, integration (Fastify `inject`) and component tests; Playwright drives the real UI against the real API on a fresh DEMO database. |
| Visual design | Approved Claude Design artifact, transcribed into `apps/web/src/styles.css`; Inter and IBM Plex Mono self-hosted via @fontsource | The artifact is visual-only (no exportable components). Self-hosted fonts keep the demo free of external services. |
| API docs | OpenAPI 3.1 generated from the Zod request schemas (`/api/openapi.json`, `docs/technical/openapi.json`) | The document cannot drift from validation; a test checks route coverage. |
| Lint | ESLint 9 + typescript-eslint, `no-explicit-any` as error | |
| Build | esbuild bundles the API into `apps/api/dist`; Vite builds the PWA | `npm run start:api` runs plain Node with no TypeScript tooling. |
| Explanations | Deterministic templates from the engine trace | The LLM adapter is off by default (`AQUA_GRID_LLM_EXPLANATION_ENABLED=false`) and is not implemented. Text can never change a score, state or recommendation. |
| Auth | Local demo accounts, `x-user-id` header | No external identity provider is required for the core demo. **Not suitable for a real deployment.** See OPEN_REQUIREMENTS (D-AUTH). |

## Consequences

- Node ≥ 22.13 is required. `node:sqlite` prints an `ExperimentalWarning`; the API filters only that one warning.
- SQLite with one writer suits one farm site. Multi-site or concurrent use needs PostgreSQL behind the same repository interface.
- Workspace packages export TypeScript source (`exports: ./src/index.ts`). This needs bundler module resolution, which is why the API is bundled for production.

## Rejected alternatives

- **better-sqlite3 or Drizzle on better-sqlite3:** needs a native build (Visual Studio build tools on Windows).
- **PostgreSQL from day one:** an external service the core demo must not depend on.
- **Next.js:** server-rendering is not needed, and it would couple UI and API.
- The superseded RAS/energy architecture and the old solver concept were not revived.
