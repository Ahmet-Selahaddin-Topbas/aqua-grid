# Test report

All output below comes from commands actually run in the build environment. Nothing was edited, apart from removing blank lines and Node's repeated `ExperimentalWarning` lines for `node:sqlite`.

- **Date:** 2026-12-01 (UTC)
- **Environment:** Linux, Node v22.23.5, npm 10.9.9, Playwright 1.65.2 using the installed Google Chrome (`AQUA_GRID_E2E_BROWSER=/usr/bin/google-chrome`).
- **Windows:** the same commands are in README.md. They were **not** run on a Windows machine in this build.

## Addendum — data export and Decision Card PDF (2026-12-20)

| Command | Result |
| --- | --- |
| `npm test` | **119 / 119 passed**, 12 files (adds API export: completeness, read-only, chain re-verified with `node:crypto` only, tamper detected, 404; web export: zip contents, CSV row counts, SQLite header, shipped `verify-audit.mjs` run with Node → INTACT and → BROKEN on a tampered copy, RFC 4180 quoting; PDF for every seeded outcome) |
| `npm run test:e2e` (REST + web app) | **9 / 9 passed** (new: both downloads, checked by file name and file signature `PK` / `%PDF`) |
| `npm run test:e2e:standalone` (single HTML file, strict CSP, sandbox) | **9 / 9 passed** (downloads go through a stand-in for the artifact platform's download permission) |

In the real artifact viewer the data download raised the platform's "Let this artifact download a file?" confirmation with the expected file name and size.

## Addendum — standalone panel (2026-12-06)

The API now runs from one framework-neutral route table (`apps/api/src/routes.ts`). Fastify serves it; the standalone panel dispatches it in the browser on sql.js.

| Gate | Result |
| --- | --- |
| `npm test` | **114 / 114 passed** (adds 4 standalone-runtime tests: same overview, same rules and triggers, export/reload with the audit chain intact, 404 parity) |
| `npm run test:e2e` (REST + web app) | **8 / 8 passed** |
| `npm run test:e2e:standalone` (single HTML file, strict CSP, sandbox without storage) | **8 / 8 passed** |
| Typecheck, lint, `npm run build`, `npm run build:standalone` | pass |
| Published page opened in the artifact viewer | started with **no console errors**; Overview, Decision Card and Governance checked |

## Summary (release 0.2)

| Gate | Command | Result |
| --- | --- | --- |
| Typecheck | `npm run typecheck` | **pass**, 0 errors |
| Lint | `npm run lint` | **pass**, 0 problems |
| Unit + integration + component | `npm test` | **110 / 110 passed**, 9 files |
| End-to-end (browser) | `npm run test:e2e` | **8 / 8 passed** |
| Build | `npm run build` | **pass** (API bundle + PWA) |

## Coverage by the directive's test categories (§16)

| Category | Where | Tests |
| --- | --- | --- |
| Unit: engine R0–R15, R6a–f, determinism, RED property test | `packages/decision-engine/test/engine.test.ts` | 23 |
| Validation: six checks, DERIVED provenance, critical items | `packages/validation/test/validation.test.ts` | 15 |
| Governance (unit): matrix, TR-16 separate from DEMO waiver, independence, display | `packages/governance/test/governance.test.ts` | 15 |
| Modules: FCR, Headroom, ΔV, capacity applicability, no invented science, microplastic | `packages/modules/test/modules.test.ts` | 9 |
| Human actions + API integration: H1–H8, re-run after HOLD, corrections A–D, pre-check, library, append-only, audit tamper detection | `apps/api/test/workflow.test.ts` | 23 |
| Governance through the API, PRODUCTION safety | `apps/api/test/governance-api.test.ts` | 9 |
| Data intake, CSV, provenance, overview figures from records, report | `apps/api/test/data-report.test.ts` | 9 |
| OpenAPI covers every registered route; bodies are the Zod contracts | `apps/api/test/openapi.test.ts` | 2 |
| UI components: Decision Card states, labels, gated actions, non-operator view | `apps/web/test/card.test.tsx` | 5 |
| UI/E2E: real browser on the panel UI against the real API | `e2e/demo-flow.spec.ts` | 8 |

## Visual check

The built API and PWA were started on a fresh `db:reset` database. All eight screens were opened in headless Chrome at 1440 px with **no console errors**, and the Overview and Decision Card were compared side by side with the approved artboards.

## Not verified

- Running on **Windows**.
- Load, concurrency and security testing.
- Any scientific validity. DEMO values are synthetic by design.

## Raw output

```text
$ npm run typecheck
> tsc -p tsconfig.json --noEmit
exit=0
$ npm run lint
> eslint .
exit=0
$ npx vitest run --reporter=verbose
 RUN  v5.1.2 /home/claude/aqua-grid
 ✓ apps/api/test/workflow.test.ts > E2E: RECOMMEND → APPROVE → EXECUTE → OUTCOME → LEARNING (synthetic DEMO) > runs the full cycle with acknowledgements and closes the decision 145ms
 ✓ apps/api/test/workflow.test.ts > E2E: RECOMMEND → APPROVE → EXECUTE → OUTCOME → LEARNING (synthetic DEMO) > is deterministic: identical inputs give identical engine results 24ms
 ✓ apps/api/test/workflow.test.ts > HOLD, NO_FEASIBLE_OPTION and external actions (TR-18) > missing critical DO → HOLD; no approve/reject; external action recorded without changing the verdict 32ms
 ✓ apps/api/test/workflow.test.ts > HOLD, NO_FEASIBLE_OPTION and external actions (TR-18) > every option RED → NO_FEASIBLE_OPTION, nothing ranked 17ms
 ✓ apps/api/test/workflow.test.ts > HOLD, NO_FEASIBLE_OPTION and external actions (TR-18) > external actions are refused after a recommendation 19ms
 ✓ apps/api/test/workflow.test.ts > Resolving a HOLD by re-running on current data > adds the missing reading, re-runs, links the records, and never edits the held decision 34ms
 ✓ apps/api/test/workflow.test.ts > Mockup corrections (panel directive §9) > A: a synthetic scoring method is labelled as such in the ranking note and the module result 17ms
 ✓ apps/api/test/workflow.test.ts > Mockup corrections (panel directive §9) > B: NOT_CRITICAL capacity is still applicable — GREEN · PARTIAL with the missing check named, never GREEN · COMPLETE 16ms
 ✓ apps/api/test/workflow.test.ts > Mockup corrections (panel directive §9) > C: DEMO waives PRODUCTION approvals but the TR-16 Data Steward approval is still required and recorded 28ms
 ✓ apps/api/test/workflow.test.ts > Mockup corrections (panel directive §9) > D: the lifecycle is branch-aware — taken path, current state and the next states still possible 23ms
 ✓ apps/api/test/workflow.test.ts > Workspace pre-check > reports missingness, accepted non-measured inputs and applicable checks without persisting anything 19ms
 ✓ apps/api/test/workflow.test.ts > Revision (H2/H3/H4) and rejection (TR-12) > H2 to a listed feasible option; RED option refused 29ms
 ✓ apps/api/test/workflow.test.ts > Revision (H2/H3/H4) and rejection (TR-12) > H3 new parameters are revalidated: RED refused, GREEN accepted 16ms
 ✓ apps/api/test/workflow.test.ts > Revision (H2/H3/H4) and rejection (TR-12) > REJECT needs a reason and blocks execution 16ms
 ✓ apps/api/test/workflow.test.ts > FEASIBLE_UNRANKED (TR-17): choose without ranking / close with no selection > CHOOSE_WITHOUT_RANKING labels the choice and allows execution 26ms
 ✓ apps/api/test/workflow.test.ts > FEASIBLE_UNRANKED (TR-17): choose without ranking / close with no selection > CLOSE_NO_SELECTION closes with a reason 14ms
 ✓ apps/api/test/workflow.test.ts > FEASIBLE_UNRANKED (TR-17): choose without ranking / close with no selection > a TEST line with two governed preference modules ranks with its TEST weights 14ms
 ✓ apps/api/test/workflow.test.ts > Maturity, roles and assessment-only > DESIGNED decision types cannot run (R0) 12ms
 ✓ apps/api/test/workflow.test.ts > Maturity, roles and assessment-only > only an Operator takes decision actions; anonymous calls are refused 26ms
 ✓ apps/api/test/workflow.test.ts > Maturity, roles and assessment-only > microplastic: assessment recorded, no recommendation, no regulatory consequence 14ms
 ✓ apps/api/test/workflow.test.ts > Decision Library and append-only memory > filters the library and refuses UPDATE/DELETE on decision memory 17ms
 ✓ apps/api/test/workflow.test.ts > Decision Library and append-only memory > a tampered audit event breaks verification at that event (triggers removed to simulate direct file tampering) 18ms
 ✓ apps/api/test/workflow.test.ts > Decision Library and append-only memory > the audit chain detects tampering only through hashes (and the table refuses edits) 27ms
 ✓ apps/web/test/card.test.tsx > Decision Card UI (approved panel design) > shows the recommendation, the synthetic-method label, PARTIAL completeness and an approve control gated by acknowledgements 329ms
 ✓ apps/web/test/card.test.tsx > Decision Card UI (approved panel design) > HOLD shows no recommendation, only the actions valid for HOLD, and a branch-aware lifecycle 85ms
 ✓ apps/web/test/card.test.tsx > Decision Card UI (approved panel design) > a non-operator sees no decision controls 59ms
 ✓ apps/web/test/card.test.tsx > Decision Card UI (approved panel design) > a choice without ranking carries the mandatory label 54ms
 ✓ apps/web/test/card.test.tsx > Decision Card UI (approved panel design) > Chip renders an em dash for missing values 2ms
 ✓ apps/api/test/data-report.test.ts > Observation intake > records a manual observation and refuses hand-entered DERIVED values 161ms
 ✓ apps/api/test/data-report.test.ts > Observation intake > CSV import validates each row and reports rejects; nothing is dropped silently 33ms
 ✓ apps/api/test/data-report.test.ts > Observation intake > a correction supersedes the old value; history is kept and validation is shown 38ms
 ✓ apps/api/test/data-report.test.ts > Overview, decision types and report > overview shows maturity per decision type under the DEMO line and the readiness gate 41ms
 ✓ apps/api/test/data-report.test.ts > Overview, decision types and report > monthly report keeps categories separate and produces no combined score 34ms
 ✓ apps/api/test/data-report.test.ts > Overview, decision types and report > overview numbers come from persisted records, not constants 38ms
 ✓ apps/api/test/data-report.test.ts > Overview, decision types and report > observation provenance shows source, correction chain and validation 29ms
 ✓ apps/api/test/data-report.test.ts > Overview, decision types and report > reference values are readable but have no direct write endpoint 15ms
 ✓ apps/api/test/data-report.test.ts > Overview, decision types and report > meta exposes the method registry honestly: no N/P method, synthetic methods flagged 14ms
 ✓ apps/api/test/governance-api.test.ts > Conditional approval matrix through the API > feasibility-affecting: specialist ≠ requester, independent approver ≠ requester, then activation creates v2 107ms
 ✓ apps/api/test/governance-api.test.ts > Conditional approval matrix through the API > the independent approver cannot approve a change they requested (TR-15b) 10ms
 ✓ apps/api/test/governance-api.test.ts > Conditional approval matrix through the API > weights: governance approval only; scientific validation not required; 50/50 refused outside TEST 12ms
 ✓ apps/api/test/governance-api.test.ts > Conditional approval matrix through the API > preference input acceptance: Data Steward approval only (TR-16) 25ms
 ✓ apps/api/test/governance-api.test.ts > Conditional approval matrix through the API > a constraint-feeding acceptance is feasibility-affecting; capacity cannot be ESTIMATED 11ms
 ✓ apps/api/test/governance-api.test.ts > Conditional approval matrix through the API > a refused attestation blocks activation and is displayed as refused 11ms
 ✓ apps/api/test/governance-api.test.ts > PRODUCTION safety > a real farm keeps FEEDING DESIGNED and is not production-ready 13ms
 ✓ apps/api/test/governance-api.test.ts > PRODUCTION safety > a TEST or DEMO rule set can never run on a real farm 19ms
 ✓ apps/api/test/governance-api.test.ts > PRODUCTION safety > role assignment rules: manager only; approver needs classes and an independence statement 13ms
 ✓ apps/api/test/openapi.test.ts > OpenAPI > describes every registered route and nothing else 110ms
 ✓ apps/api/test/openapi.test.ts > OpenAPI > request bodies are the Zod contracts (e.g. ESTIMATED capacity is not representable) 4ms
 ✓ packages/decision-engine/test/engine.test.ts > R0 / R0a maturity > R0: a DESIGNED type never runs 3ms
 ✓ packages/decision-engine/test/engine.test.ts > R0 / R0a maturity > R0a: ASSESSMENT_ONLY records an assessment with no ranking or recommendation 2ms
 ✓ packages/decision-engine/test/engine.test.ts > R1 HOLD on critical data > fails critical item → HOLD, failing items listed, nothing evaluated 1ms
 ✓ packages/decision-engine/test/engine.test.ts > Capacity rules R6a–R6f > R6c: Environment constraint + CRITICAL capacity + no verified capacity → HOLD 1ms
 ✓ packages/decision-engine/test/engine.test.ts > Capacity rules R6a–R6f > R6c: OPEN capacity dependency behaves as CRITICAL 0ms
 ✓ packages/decision-engine/test/engine.test.ts > Capacity rules R6a–R6f > R6d: NOT_CRITICAL + other checks GREEN → proceeds with GREEN · PARTIAL, never a bare GREEN 1ms
 ✓ packages/decision-engine/test/engine.test.ts > Capacity rules R6a–R6f > R6e: Environment constraint with no evaluable check → HOLD 0ms
 ✓ packages/decision-engine/test/engine.test.ts > Capacity rules R6a–R6f > R6f: Environment not a constraint → capacity has no feasibility effect 1ms
 ✓ packages/decision-engine/test/engine.test.ts > Capacity rules R6a–R6f > complete assessment shows a bare state only with COMPLETE 1ms
 ✓ packages/decision-engine/test/engine.test.ts > Feasibility R3–R8 > R4: RED removes an option even with the best preference score 1ms
 ✓ packages/decision-engine/test/engine.test.ts > Feasibility R3–R8 > R5: AMBER stays feasible with a caution 1ms
 ✓ packages/decision-engine/test/engine.test.ts > Feasibility R3–R8 > R8: all options RED → NO_FEASIBLE_OPTION 0ms
 ✓ packages/decision-engine/test/engine.test.ts > Ranking R9–R15 (TR-9, TR-14) > R10: PRIMARY Production unavailable → FEASIBLE_UNRANKED even though Economy qualifies 0ms
 ✓ packages/decision-engine/test/engine.test.ts > Ranking R9–R15 (TR-9, TR-14) > R10: unapproved methodology never enters the ranking set 0ms
 ✓ packages/decision-engine/test/engine.test.ts > Ranking R9–R15 (TR-9, TR-14) > R11: one eligible module ranks alone, no weights 0ms
 ✓ packages/decision-engine/test/engine.test.ts > Ranking R9–R15 (TR-9, TR-14) > R12: two eligible modules without governed weights → FEASIBLE_UNRANKED (no invented default) 0ms
 ✓ packages/decision-engine/test/engine.test.ts > Ranking R9–R15 (TR-9, TR-14) > R12: two eligible modules with TEST weights → weighted sum 1ms
 ✓ packages/decision-engine/test/engine.test.ts > Ranking R9–R15 (TR-9, TR-14) > R13/R14 (TR-14): no AMBER penalty — higher-scoring AMBER ranks first 0ms
 ✓ packages/decision-engine/test/engine.test.ts > Ranking R9–R15 (TR-9, TR-14) > R14 (TR-14): equal scores → GREEN (fewer cautions) first 0ms
 ✓ packages/decision-engine/test/engine.test.ts > Ranking R9–R15 (TR-9, TR-14) > normalisation: equal values all score 100; direction respected 0ms
 ✓ packages/decision-engine/test/engine.test.ts > Determinism and RED safety > same inputs and rule-set version → identical result 1ms
 ✓ packages/decision-engine/test/engine.test.ts > Determinism and RED safety > property: a RED option is never feasible or recommended at any score or weight 36ms
 ✓ packages/decision-engine/test/engine.test.ts > Explanation (template, from trace only) > describes FEASIBLE_UNRANKED without claiming a recommendation 0ms
 ✓ packages/validation/test/validation.test.ts > Six validation checks > passes a clean measurement 2ms
 ✓ packages/validation/test/validation.test.ts > Six validation checks > 1 missing value 1ms
 ✓ packages/validation/test/validation.test.ts > Six validation checks > 2 invalid unit 0ms
 ✓ packages/validation/test/validation.test.ts > Six validation checks > 3 invalid range — only unit-implied physical bounds 0ms
 ✓ packages/validation/test/validation.test.ts > Six validation checks > unit conversion t → kg is applied for the range check 0ms
 ✓ packages/validation/test/validation.test.ts > Six validation checks > 4 future and stale timestamps 0ms
 ✓ packages/validation/test/validation.test.ts > Six validation checks > 5 invalid source 0ms
 ✓ packages/validation/test/validation.test.ts > Six validation checks > 6 cross-variable: mortality cannot exceed fish count 1ms
 ✓ packages/validation/test/validation.test.ts > DERIVED provenance (TR-16) > DERIVED keeps its label and carries ESTIMATED uncertainty from its chain 2ms
 ✓ packages/validation/test/validation.test.ts > DERIVED provenance (TR-16) > a broken source chain is a cross-variable failure 0ms
 ✓ packages/validation/test/validation.test.ts > Critical-item policy (V-9…V-16) > missing critical value → failure (HOLD) 0ms
 ✓ packages/validation/test/validation.test.ts > Critical-item policy (V-9…V-16) > undeclared ESTIMATED critical value → failure 0ms
 ✓ packages/validation/test/validation.test.ts > Critical-item policy (V-9…V-16) > declared and approved ESTIMATED preference input → accepted, acknowledgement required 0ms
 ✓ packages/validation/test/validation.test.ts > Critical-item policy (V-9…V-16) > context-only accepted input needs no acknowledgement 0ms
 ✓ packages/validation/test/validation.test.ts > Critical-item policy (V-9…V-16) > latest observation: cage-specific beats farm-level; superseded values are ignored 0ms
 ✓ packages/governance/test/governance.test.ts > Conditional approval matrix (Memo v0.4 §11.2) > matches the binding matrix 2ms
 ✓ packages/governance/test/governance.test.ts > Conditional approval matrix (Memo v0.4 §11.2) > classifies changes by payload and target label 0ms
 ✓ packages/governance/test/governance.test.ts > Conditional approval matrix (Memo v0.4 §11.2) > TR-16 Data Steward approval is separate from the DEMO/TEST waiver of PRODUCTION approvals 0ms
 ✓ packages/governance/test/governance.test.ts > Independence rules (TR-15b, TR-15c) > requester cannot validate own change 1ms
 ✓ packages/governance/test/governance.test.ts > Independence rules (TR-15b, TR-15c) > requester cannot approve own change 0ms
 ✓ packages/governance/test/governance.test.ts > Independence rules (TR-15b, TR-15c) > unassigned person cannot approve; a Manager role alone is not enough 0ms
 ✓ packages/governance/test/governance.test.ts > Independence rules (TR-15b, TR-15c) > approver assignment must cover the change class 0ms
 ✓ packages/governance/test/governance.test.ts > Independence rules (TR-15b, TR-15c) > Manager cannot replace specialist validation 0ms
 ✓ packages/governance/test/governance.test.ts > Independence rules (TR-15b, TR-15c) > a qualified independent specialist may give both attestations, as two records 1ms
 ✓ packages/governance/test/governance.test.ts > Independence rules (TR-15b, TR-15c) > weights need governance approval but no scientific validation 0ms
 ✓ packages/governance/test/governance.test.ts > Independence rules (TR-15b, TR-15c) > preference-only ESTIMATED/PROXY acceptance: Data Steward approval, no independence check 0ms
 ✓ packages/governance/test/governance.test.ts > Activation and display (TR-15a) > missing approval keeps the change inactive 0ms
 ✓ packages/governance/test/governance.test.ts > Activation and display (TR-15a) > refused approval → REFUSED and cannot activate 0ms
 ✓ packages/governance/test/governance.test.ts > Activation and display (TR-15a) > display distinguishes required-completed, required-missing, required-refused and not-required 0ms
 ✓ packages/governance/test/governance.test.ts > Activation and display (TR-15a) > TEST/DEMO rule sets are never usable on a real farm 0ms
 ✓ packages/modules/test/modules.test.ts > Formulas stated by the documents > FCR = feed supplied / biomass gain, DERIVED with provenance and the O-14 note 2ms
 ✓ packages/modules/test/modules.test.ts > Formulas stated by the documents > FCR refuses zero gain 1ms
 ✓ packages/modules/test/modules.test.ts > Formulas stated by the documents > Headroom and Headroom Ratio 0ms
 ✓ packages/modules/test/modules.test.ts > Formulas stated by the documents > ΔV = processed − whole 0ms
 ✓ packages/modules/test/modules.test.ts > Module contracts without invented science > Production is UNAVAILABLE with no approved methodology (TR-3) 0ms
 ✓ packages/modules/test/modules.test.ts > Module contracts without invented science > Environment: no capacity, no N/P method, no cut-off → all UNAVAILABLE, never GREEN 0ms
 ✓ packages/modules/test/modules.test.ts > Module contracts without invented science > capacity: NOT_CRITICAL keeps the check applicable; only NOT_APPLICABLE removes it 0ms
 ✓ packages/modules/test/modules.test.ts > Module contracts without invented science > synthetic methods are refused under a PRODUCTION rule set 0ms
 ✓ packages/modules/test/modules.test.ts > Microplastic detection (TR-13) > density only when sample quantity and unit are defined; interpretation INFORMATIONAL 1ms
 Test Files  9 passed (9)
      Tests  110 passed (110)
   Start at  23:26:34
   Duration  4.48s (tests 55%, import 35%, transform 9%, worker 1%)
    Isolate  9 workers spawned · ~90ms startup each (spawn + environment, per file)
             at least ~719ms faster with isolate: false — reuses workers across files instead of one per file
exit=0
$ npm run test:e2e   (AQUA_GRID_E2E_BROWSER=/usr/bin/google-chrome)
Running 8 tests using 1 worker
  ✓  1 e2e/demo-flow.spec.ts:16:1 › Overview shows figures computed from records, the queue and the synthetic banner (906ms)
  ✓  2 e2e/demo-flow.spec.ts:28:1 › RECOMMEND → acknowledgements → APPROVE → execution → outcome → learning note → CLOSED (1.6s)
  ✓  3 e2e/demo-flow.spec.ts:51:1 › HOLD → add the missing reading → re-run on current data as a linked decision (1.5s)
  ✓  4 e2e/demo-flow.spec.ts:63:1 › FEASIBLE_UNRANKED → choose without ranking carries the mandatory label (1.1s)
  ✓  5 e2e/demo-flow.spec.ts:74:1 › Workspace → evaluate → REJECT with a reason; NO_FEASIBLE_OPTION for low oxygen (1.6s)
  ✓  6 e2e/demo-flow.spec.ts:91:1 › A revision to RED parameters is refused (H4) (1.2s)
  ✓  7 e2e/demo-flow.spec.ts:104:1 › Governance: requested by the Manager, approved by the Data Steward, activated as a new version (1.5s)
  ✓  8 e2e/demo-flow.spec.ts:119:1 › A non-operator sees no decision controls; the audit chain verifies (1.1s)
  8 passed (13.6s)
exit=0
$ npm run build
  apps/api/dist/server.js    2.9mb ⚠️
  apps/api/dist/cli.js     904.5kb
⚡ Done in 262ms
API bundle written to apps/api/dist
dist/index.html                                                     0.56 kB │ gzip:  0.33 kB
dist/assets/inter-vietnamese-400-normal-DMkecbls.woff2              4.97 kB
dist/assets/inter-vietnamese-600-normal-Cc8MFFhd.woff2              5.10 kB
dist/assets/inter-vietnamese-700-normal-DlLaEgI2.woff2              5.10 kB
dist/assets/inter-vietnamese-500-normal-DOriooB6.woff2              5.11 kB
dist/assets/inter-greek-ext-400-normal-DGGRlc-M.woff2               5.26 kB
dist/assets/inter-greek-ext-500-normal-C4iEst2y.woff2               5.42 kB
dist/assets/inter-greek-ext-600-normal-DRtmH8MT.woff2               5.43 kB
dist/assets/inter-greek-ext-700-normal-qfdV9bQt.woff2               5.44 kB
dist/assets/ibm-plex-mono-vietnamese-500-normal-C8zxqsMH.woff       5.61 kB
dist/assets/ibm-plex-mono-cyrillic-ext-500-normal-BIfNGwUT.woff     5.77 kB
dist/assets/ibm-plex-mono-vietnamese-500-normal-DZ4AoWbu.woff2      6.04 kB
dist/assets/inter-vietnamese-400-normal-Bbgyi5SW.woff               6.50 kB
dist/assets/inter-vietnamese-500-normal-mJboJaSs.woff               6.59 kB
dist/assets/inter-vietnamese-700-normal-BZaoP0fm.woff               6.63 kB
dist/assets/inter-vietnamese-600-normal-BuLX-rYi.woff               6.64 kB
dist/assets/ibm-plex-mono-cyrillic-ext-500-normal-BqneJy0T.woff2    6.97 kB
dist/assets/inter-greek-ext-400-normal-KugGGMne.woff                7.06 kB
dist/assets/inter-greek-ext-500-normal-2j5mBUwD.woff                7.19 kB
dist/assets/ibm-plex-mono-cyrillic-500-normal-Ael50iVv.woff         7.20 kB
dist/assets/inter-greek-ext-600-normal-B8X0CLgF.woff                7.21 kB
dist/assets/inter-greek-ext-700-normal-BoQ6DsYi.woff                7.21 kB
dist/assets/inter-cyrillic-400-normal-obahsSVq.woff2                7.71 kB
dist/assets/inter-greek-400-normal-B4URO6DV.woff2                   7.77 kB
dist/assets/inter-cyrillic-500-normal-BasfLYem.woff2                7.90 kB
dist/assets/inter-cyrillic-700-normal-CjBOestx.woff2                7.90 kB
dist/assets/inter-greek-500-normal-BIZE56-Y.woff2                   7.92 kB
dist/assets/inter-greek-700-normal-C3JjAnD8.woff2                   7.92 kB
dist/assets/inter-greek-600-normal-plRanbMR.woff2                   7.94 kB
dist/assets/inter-cyrillic-600-normal-CWCymEST.woff2                7.97 kB
dist/assets/ibm-plex-mono-cyrillic-500-normal-Bq9vWWag.woff2        8.46 kB
dist/assets/inter-cyrillic-400-normal-HOLc17fK.woff                 9.78 kB
dist/assets/inter-cyrillic-700-normal-DrXBdSj3.woff                 9.91 kB
dist/assets/inter-greek-400-normal-q2sYcFCs.woff                    9.92 kB
dist/assets/inter-cyrillic-600-normal-4D_pXhcN.woff                 9.93 kB
dist/assets/inter-cyrillic-500-normal-CxZf_p3X.woff                 9.94 kB
dist/assets/inter-greek-500-normal-Xzm54t5V.woff                    9.98 kB
dist/assets/inter-greek-700-normal-BUv2fZ6O.woff                    9.98 kB
dist/assets/inter-greek-600-normal-BZpKdvQh.woff                   10.03 kB
dist/assets/inter-cyrillic-ext-400-normal-BQZuk6qB.woff2           10.23 kB
dist/assets/inter-cyrillic-ext-500-normal-B0yAr1jD.woff2           10.43 kB
dist/assets/inter-cyrillic-ext-600-normal-Dfes3d0z.woff2           10.48 kB
dist/assets/inter-cyrillic-ext-700-normal-BjwYoWNd.woff2           10.49 kB
dist/assets/ibm-plex-mono-latin-ext-500-normal-CZ70TYgx.woff       11.76 kB
dist/assets/ibm-plex-mono-latin-500-normal-CB9ihrfo.woff           13.15 kB
dist/assets/inter-cyrillic-ext-400-normal-DQukG94-.woff            13.33 kB
dist/assets/inter-cyrillic-ext-700-normal-LO58E6JB.woff            13.40 kB
dist/assets/ibm-plex-mono-latin-ext-500-normal-CAhNIIs5.woff2      13.43 kB
dist/assets/inter-cyrillic-ext-500-normal-BmqWE9Dz.woff            13.45 kB
dist/assets/inter-cyrillic-ext-600-normal-Bcila6Z-.woff            13.46 kB
dist/assets/ibm-plex-mono-latin-500-normal-DSY6xOcd.woff2          14.88 kB
dist/assets/inter-latin-400-normal-C38fXH4l.woff2                  23.66 kB
dist/assets/inter-latin-500-normal-Cerq10X2.woff2                  24.27 kB
dist/assets/inter-latin-700-normal-Yt3aPRUw.woff2                  24.35 kB
dist/assets/inter-latin-600-normal-LgqL8muc.woff2                  24.45 kB
dist/assets/inter-latin-400-normal-CyCys3Eg.woff                   30.69 kB
dist/assets/inter-latin-600-normal-CiBQ2DWP.woff                   31.26 kB
dist/assets/inter-latin-500-normal-BL9OpVg8.woff                   31.28 kB
dist/assets/inter-latin-700-normal-BLAVimhd.woff                   31.32 kB
dist/assets/inter-latin-ext-400-normal-C1nco2VV.woff2              35.00 kB
dist/assets/inter-latin-ext-500-normal-CV4jyFjo.woff2              36.02 kB
dist/assets/inter-latin-ext-700-normal-Ca8adRJv.woff2              36.24 kB
dist/assets/inter-latin-ext-600-normal-D2bJ5OIk.woff2              36.26 kB
dist/assets/inter-latin-ext-400-normal-77YHD8bZ.woff               47.56 kB
dist/assets/inter-latin-ext-500-normal-BxGbmqWO.woff               48.49 kB
dist/assets/inter-latin-ext-700-normal-TidjK2hL.woff               48.63 kB
dist/assets/inter-latin-ext-600-normal-CIVaiw4L.woff               48.66 kB
dist/assets/index-BitKV62z.css                                     21.72 kB │ gzip:  4.15 kB
dist/assets/index-CZA-SoBt.js                                     310.18 kB │ gzip: 90.66 kB
✓ built in 174ms
exit=0
```
