# Open requirements and blockers

Nothing below was invented to make the software look complete. Each item stays OPEN until a sourced value or method is approved through governance (Memo v0.4). TR rulings are not reopened here.

## Blocking real-farm use

| ID | Item | Effect in the software today | Unblocked by |
| --- | --- | --- | --- |
| O-5 | No sourced Production methodology (FI-1…FI-6 not available — greenfield) | Production preference is UNAVAILABLE on a PRODUCTION line. FEEDING baseline stays DESIGNED. | A sourced method, registered in `packages/modules/src/methods.ts`, approved as PREFERENCE_METHODOLOGY (SV + independent GA) |
| O-6 | No N/P pressure method, coefficients or retention factors | N/P pressure is always UNAVAILABLE. Headroom has no load method on PRODUCTION. | Specialist-reviewed method implementing `NpPressureMethod` |
| O-7 | No site-specific environmental cut-offs | Environment checks are UNAVAILABLE on PRODUCTION. Only synthetic DEMO cut-offs exist. | ADD_THRESHOLD changes with sources (FEASIBILITY_AFFECTING: SV + GA) |
| O-24 | No verified carrying capacity | R6a/R6c: Headroom not computed; HOLD when capacity is critical | SET_CAPACITY (MEASURED or DERIVED only; ESTIMATED/PROXY refused) |
| O-14 | Critical Feeding inputs, data-age limits, biomass-gain definition | No staleness limit set; FCR carries the O-14 note | Policy decision, then SET_INPUT_ACCEPTANCE changes |
| O-19a / O-19b | Operational question, alternatives and human decision for MARINE_CAPACITY_NP and MICROPLASTIC_QUALITY | MARINE_CAPACITY_NP is DESIGNED; MICROPLASTIC_QUALITY is ASSESSMENT_ONLY | Activation checklist completed |
| O-20 | Quality effect in FEEDING | Baseline effect is OPEN. The DEMO override sets NOT_APPLICABLE (synthetic only). | Ruling on Quality's role |
| O-23 | Applicable environmental checks for FEEDING | Baseline list empty | Ruling plus thresholds (O-7) |
| O-25 / O-26 / O-27 | Processed forms, Quality/Environment effects, meaning of Cv | VALUE_CREATION is DESIGNED; ΔV only as a formula | Rulings |
| O-13 / TR-13 | Microplastic density unit, detection-confidence threshold, quality/harvest threshold | Density computed only if sample quantity and unit exist (not in DEMO). No threshold, no regulatory consequence. | Official source or validated institutional rule |

## Deployment requirements (not software defects)

| ID | Item |
| --- | --- |
| D-AUTH | Replace the `x-user-id` demo header with real authentication (for example OIDC) before any real-farm use. |
| D-ROLES | Assign real people to the six roles, including at least one Independent Authorised Approver per change class (TR-15). If none is available, changes stay inactive. |
| D-FARM | Create the real farm, cages and a PRODUCTION rule-set line through a controlled bootstrap. No real farm is seeded. |
| D-DB | SQLite suits one site. Use PostgreSQL behind the repository for multi-user or multi-site use, and set up backups. |
| D-PILOT | Pilot site and data agreements. The superseded Adana pilot concept was not revived. |

## Design and delivery notes

- The design PDF named in the build directive was not among the uploaded files. The UI was implemented from the approved Claude Design artifact itself. If the PDF differs from the artifact, the differences still need reconciling.
- Harvest lots exist in the schema, but no UI flow creates or selects one yet.
- The directive prefers Drizzle ORM "or equivalent". A typed repository over Node's built-in SQLite is used instead (ADR-001): it needs no native build on Windows, and only the repository writes SQL.

## Known technical limits of the MVP

- CSV import is a simple comma split, with no quoted fields.
- The service worker caches the app shell only. There is no offline data entry.
- The LLM explanation adapter is not implemented. The flag exists and is off.
- `node:sqlite` is marked experimental by Node. Its warning is filtered in the API, but may still appear in test output.
- E2E tests need a Chromium-family browser: `npm run e2e:install`, or point `AQUA_GRID_E2E_BROWSER` at an installed Chrome/Edge.
