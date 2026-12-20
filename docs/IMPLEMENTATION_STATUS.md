# Implementation status

**Date:** 2026-12-01. **Release:** 0.2, the approved panel design connected to the deterministic core.

## Five separate states

These five states are independent. A UI page existing never counts as any of them.

| State | Meaning | Where AQUA-GRID stands |
| --- | --- | --- |
| **Technically implemented** | The code exists | Shared core, DEMO workflow, all 8 screens, REST API, OpenAPI |
| **Tested** | Automated tests ran and passed | 110 Vitest tests + 8 Playwright E2E tests, all passing; typecheck, lint, build clean (see TEST_REPORT.md) |
| **Scientifically validated** | A Qualified Specialist validated the method or values for real use | **Nothing.** No Production method, N/P method, capacity, site cut-off or microplastic rule exists. DEMO values are synthetic. |
| **Governance approved** | Required approvals recorded on a PRODUCTION line | **Nothing for a real farm.** Only TEST/DEMO lines exist. The TR-16 Data Steward approvals in the DEMO are recorded as such. |
| **Available for PRODUCTION** | Readiness gate passes on a real farm | **No.** The readiness gate reports 5 of 8 items met on the DEMO farm (synthetic farm, no PRODUCTION line, no active validated decision type). |

## Design

- **Source of the visual design:** the Claude Design artifact **"AQUA-GRID — Panel arayüzü taslağı"**, files `Main.dc.html` (Overview) and `Card.dc.html` (Decision Card).
- **How it was used:** the artifact is visual-only (no exportable React components), so its tokens, layout and hierarchy were transcribed once into `apps/web/src/styles.css` and the page components.
- **What was preserved:** navy sidebar, light workspace, white cards, teal actions, GREEN/AMBER/RED chips, yellow synthetic banner, Inter + IBM Plex Mono (self-hosted).
- **The six other screens** use the same classes and tokens.
- **The design PDF** named in the directive was not among the uploaded files. The artifact source itself was used as the reference. Its file hashes matched the version approved by the owner.

### Mockup content corrected in behaviour (directive §9)

| Item | Mockup | Implemented |
| --- | --- | --- |
| A — synthetic score | "Production 80 (synthetic)" | Ranking note, method description and card carry `SYNTHETIC DEMO SCORING METHOD — NOT SCIENTIFICALLY VALIDATED — NOT APPROVED FOR PRODUCTION`. A synthetic method is refused on PRODUCTION lines. |
| B — capacity completeness | "All evaluated checks GREEN · COMPLETE" | A NOT_CRITICAL capacity check stays applicable, so the card shows `GREEN · PARTIAL — Carrying capacity (Headroom) not assessed`. A new `NOT_APPLICABLE` capacity dependency removes the check where that is the ruling. |
| C — DEMO vs Data Steward | "test/demo change, no approvals required" | TEST/DEMO waives only scientific validation and independent approval. Preference-only ESTIMATED/PROXY acceptance is PREFERENCE_INPUT_ACCEPTANCE on every line and needs Data Steward approval; the DEMO seed records it (DS COMPLETED). |
| D — lifecycle | one 8-step pipeline | 14 states with a transition graph. The card shows the path taken, the current state and the states still possible, plus a full branch map. HOLD, REJECTED and CLOSED_NO_SELECTION are terminal branches. |
| Numbers | fixed "2", "1", "0", "5 of 8", "68 events" | Computed from persisted records on every request. |

## By capability

| Capability | Implemented | Tested |
| --- | --- | --- |
| Domain model, enums, Zod contracts, OpenAPI from the same schemas | ✔ | ✔ (route coverage test) |
| Module roles: analysis priority × decision effect (TR-8) | ✔ | ✔ |
| Maturity DESIGNED / ASSESSMENT_ONLY / ACTIVE + activation checklist | ✔ | ✔ |
| Validation gate: six checks, critical-item policy, DERIVED provenance (TR-16) | ✔ | ✔ |
| Observation provenance view (source, derivation, correction chain, audit) | ✔ | ✔ |
| Decision engine R0–R15, R6a–R6f, deterministic, RED never feasible (property test) | ✔ | ✔ |
| Capacity applicability (NOT_CRITICAL ≠ NOT_APPLICABLE) | ✔ | ✔ |
| Human actions H1–H8, acknowledgements, reasons, revalidation | ✔ | ✔ (API + E2E) |
| HOLD resolution: add missing reading → re-run as a new linked decision | ✔ | ✔ (API + E2E) |
| Branch-aware lifecycle (14 states) | ✔ | ✔ |
| Governance: 6 roles, conditional matrix, requester separation, DS approval, versioned activation, readiness | ✔ | ✔ (API + E2E) |
| Append-only Decision Library + hash-chained audit, tamper detection | ✔ | ✔ |
| Overview: figures, action queue, cage readings, maturity, recent decisions, readiness | ✔ | ✔ (API + E2E) |
| Decision Card: all prompt §14 items (table below) | ✔ | ✔ (component + E2E) |
| Data & Validation, Workspace (pre-check), Library, Governance, Farm Performance, Audit screens | ✔ | ✔ (E2E) |
| Monthly report with separate categories, no combined score | ✔ | ✔ |
| Data export (.zip: CSV, JSON, audit chain + independent verify script, SQLite in standalone); read only | ✔ | ✔ (API + web + E2E, both runtimes) |
| Decision Card PDF from the stored record (standard fonts, synthetic label on every page) | ✔ | ✔ (every seeded outcome + E2E) |
| FEEDING | ✔ DEMO/TEST only | ✔ | 
| Production preference method | contract + synthetic DEMO method only | ✔ |
| Environment thresholds / capacity / Headroom | mechanism; synthetic DEMO cut-offs; no capacity | ✔ |
| N/P pressure | contract only, always UNAVAILABLE | ✔ |
| MARINE_CAPACITY_NP, VALUE_CREATION | DESIGNED (refuse to run) | ✔ |
| MICROPLASTIC_QUALITY | ASSESSMENT_ONLY, informational, no threshold | ✔ |
| Authentication | demo `x-user-id` only | — |
| LLM explanation | not implemented, flag off | — |

## Decision Card — prompt §14 checklist

| # | Item | On the card |
| --- | --- | --- |
| 1 | Decision ID | header |
| 2 | Farm/cage context | header title and breadcrumb (harvest lots exist in the schema; no UI flow yet) |
| 3 | Decision type | header title |
| 4 | Timestamp and data age | lifecycle / record times; age per input |
| 5 | Engine outcome | outcome box and status chip |
| 6 | Recommendation only if one exists | "System recommendation" box only for RECOMMEND; otherwise a "System outcome" box |
| 7 | Alternatives considered | option cards |
| 8 | Feasibility of each option | option chip (RED · NOT FEASIBLE / AMBER · RANK n / GREEN …) |
| 9 | Module states and effects | option card lines + module roles in the governance panel |
| 10 | Environmental state and completeness | `Environment: GREEN · PARTIAL — … not assessed` |
| 11 | Critical constraints and sources | RED/AMBER lines (source on hover), critical-input failures |
| 12 | Key inputs, units, data statuses | Inputs used (other values on record collapsed) |
| 13 | Expected effects only with a validated method | statement that none is shown |
| 14 | Economic comparison where available | Why section, marked information-only when not approved |
| 15 | Ranking set and weights | ranking note in the outcome box |
| 16 | Rationale from the trace | Why section + rules fired + trace hash |
| 17 | AMBER cautions and acknowledgement state | option cards, acknowledgement boxes, recorded acks |
| 18 | Non-measured inputs and uncertainty | inputs table + acknowledgement |
| 19 | Governance history | Rule set & governance panel with SV / GA / DS per version |
| 20 | Human-action status and history | lifecycle + Decision record |
| 21 | Rule-set version and provenance | Rule set & governance panel |
| 22 | Synthetic/TEST/DEMO labels | header chips + banner |
