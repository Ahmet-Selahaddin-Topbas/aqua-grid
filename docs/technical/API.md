# AQUA-GRID REST API

The machine-readable contract is OpenAPI 3.1: `GET /api/openapi.json` or [`openapi.json`](openapi.json). Its request bodies are generated from the same Zod schemas the server validates with, and a test fails if a route is missing from it. This page is a readable summary.

- **Base URL:** `http://localhost:4000`. In development the web app proxies `/api` from `http://localhost:5173`.
- **Format:** JSON in and out. Request bodies are validated with Zod; a failure returns `400 VALIDATION_ERROR` with the issues.
- **Acting user:** every non-GET request needs the header `x-user-id: <user id>` (a local demo account). Missing or unknown → `401`. This is a demo mechanism, not authentication (see OPEN_REQUIREMENTS D-AUTH).

**Error shape**

```json
{ "error": "CODE", "message": "text", "details": null }
```

| Status | Meaning |
| --- | --- |
| 400 | invalid input |
| 401 | no or unknown user |
| 403 | role or independence rule refused (e.g. `NOT_OPERATOR`, `REQUESTER_CANNOT_VALIDATE`, `NO_VALID_APPROVER_ASSIGNMENT`) |
| 404 | not found |
| 409 | state or rule conflict (e.g. `DECISION_TYPE_DESIGNED`, `CAUTION_ACK_REQUIRED`, `REJECT_NOT_ALLOWED`, `NOT_ACTIVATABLE`, `SYNTHETIC_IN_PRODUCTION`, `FIFTY_FIFTY_TEST_ONLY`, `TEST_DEMO_ON_REAL_FARM`) |

Numbers in responses carry their provenance: `dataStatus`, `isSynthetic` / `synthetic`, `source`, `unit`.

## System

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/health` | status, audit-chain check, LLM flag (off) |
| GET | `/api/openapi.json` | OpenAPI 3.1 document |
| GET | `/api/meta` | labels, decision types, approval matrix, baseline profiles with OPEN items, method registry |
| GET | `/api/users` | demo users with their role assignments |
| GET | `/api/variables` | variable catalogue (units, physical bounds, OPEN notes) |
| GET | `/api/data-sources` | data sources with quality status and synthetic flag |

## Farms, overview, report

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/farms` | |
| GET | `/api/farms/:id` | cages, rule sets, role assignments |
| GET | `/api/farms/:id/overview` | panel Overview: summary figures, action queue (with the next permitted action), cage readings (value, unit, time, data status, validation, missingness, threshold state), maturity, recent decisions, readiness — all computed from records |
| GET | `/api/farms/:id/precheck?decisionType=&cageId=&line=` | Workspace pre-check: critical inputs, accepted non-measured inputs, capacity, applicable checks, approved methods. Persists nothing. |
| GET | `/api/farms/:id/decision-types?line=DEMO` | resolved profiles under a rule-set line |
| GET | `/api/farms/:id/readiness` | PRODUCTION deployment checklist computed from governance records (`met`, `total`, `notReadyBecause`) |
| GET | `/api/farms/:id/reports/monthly?month=YYYY-MM` | Farm Performance; categories separate |
| GET | `/api/farms/:id/reference-values` | read only; created only by activating SET_CAPACITY |

## Observations and detections

| Method | Path | Body / notes |
| --- | --- | --- |
| GET | `/api/farms/:id/observations?cageId=` | current values with the six-check validation; superseded count |
| POST | `/api/observations` | `{farmId, cageId?, variableCode, value, unit, observedAt, sourceId, dataStatus: MEASURED\|ESTIMATED\|PROXY, qualityStatus?, supersedesId?}`. Operator or Data Steward. `DERIVED` is refused (calculations only). A correction = new observation with `supersedesId`. |
| POST | `/api/farms/:id/observations/import` | `{csv}`; header `cage_id,variable_code,value,unit,observed_at,source_id,data_status,quality_status`; per-row result |
| GET | `/api/observations/:id` | provenance: source, derivation, correction chain, validation, audit events |
| GET | `/api/farms/:id/detections` | microplastic detection records |
| POST | `/api/detections` | `{farmId, sample{label, sampleType, quantity?, quantityUnit?, collectedAt}, classes[{className, count, meanConfidence?}], model{name?, version?, confidenceThreshold?, calibrationStatus?}, sourceId}` |

## Decision cycle

| Method | Path | Body / notes |
| --- | --- | --- |
| POST | `/api/decisions` | `{farmId, cageId?, decisionType, ruleSetLine?, options:[{label, parameters{}}], detectionId?}`. Runs validation + modules + engine in one call and returns the Decision Card (201). DESIGNED → 409. ASSESSMENT_ONLY microplastic needs `detectionId`. |
| GET | `/api/decisions?farmId=&cageId=&decisionType=&outcome=&status=&from=&to=&ruleSetVersion=` | Decision Library |
| GET | `/api/decisions/:id` | Decision Card, including `lifecycle` {taken, current, next, terminal} and `rerun` {of, by} |
| POST | `/api/decisions/:id/rerun` | Operator; HOLD only, once. Creates a NEW decision with the same alternatives on current data, linked by `rerun_of`. The held record is not changed. |

### Human actions (Operator only; each returns `{card}`)

| Path | Allowed when | Body |
| --- | --- | --- |
| `POST /api/decisions/:id/approve` (H1) | RECOMMENDED | `{cautionAcknowledged, uncertaintyAcknowledged, reason?}` |
| `POST /api/decisions/:id/revise` (H2/H3) | RECOMMENDED | `{reason, optionId}` or `{reason, newOption{label, parameters}}` + acks. Revalidated; RED or not assessable → 409 `REVISION_BLOCKED`. |
| `POST /api/decisions/:id/reject` (H7) | RECOMMENDED only | `{reason}` |
| `POST /api/decisions/:id/choose` (H5) | FEASIBLE_UNRANKED | `{optionId, reason}` + acks; revalidated at selection |
| `POST /api/decisions/:id/close-no-selection` (H8) | FEASIBLE_UNRANKED | `{reason}` |
| `POST /api/decisions/:id/external-actions` (H6) | engine outcome HOLD or NO_FEASIBLE_OPTION | `{action, reason, parameters?}`; returns `createdId`; verdict unchanged |
| `POST /api/decisions/:id/execution` | APPROVED, REVISED, CHOSEN_WITHOUT_RANKING | `{executedParameters, deviationNote?}` |
| `POST /api/decisions/:id/outcome` | EXECUTED, or with `externalActionId` | `{summary, values?, externalActionId?}`; adds an evaluation "expected effect not estimated" |
| `POST /api/decisions/:id/learning-notes` | any (Operator, Manager, Data Steward) | `{text, category?, proposesRuleChange?}`; closes after OUTCOME_RECORDED |

## Governance

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/farms/:id/rule-sets` | all versions |
| GET | `/api/rule-sets/:id` | with lineage and approval display |
| GET | `/api/farms/:id/rule-changes` | with status, missing approvals, approval display |
| GET | `/api/rule-changes/:id` | |
| POST | `/api/rule-changes` | `{farmId, targetRuleSetLine, payload, rationale, evidenceReferences}`. Payload kinds: `ADD_THRESHOLD`, `SET_WEIGHTS`, `APPROVE_METHOD`, `SET_INPUT_ACCEPTANCE`, `SET_CAPACITY`, `SET_HEADROOM_RULE`. Change type is derived from payload and target label. |
| POST | `/api/rule-changes/:id/scientific-validation` | `{verdict: APPROVED\|REFUSED, reference, evidenceReference?, qualificationReference?}`; Qualified Specialist ≠ requester |
| POST | `/api/rule-changes/:id/governance-approval` | same body; Independent Authorised Approver for the change class, ≠ requester |
| POST | `/api/rule-changes/:id/data-steward-approval` | same body; PREFERENCE_INPUT_ACCEPTANCE only |
| POST | `/api/rule-changes/:id/activate` | Manager or Data Steward; only when all required approvals are present and none refused; creates a new rule-set version |
| GET | `/api/farms/:id/role-assignments` | |
| POST | `/api/role-assignments` | Manager only; `{userId, role, farmId, changeClasses?, validTo?, independenceStatement?, qualificationReference?}` |

**Approval matrix** (Memo v0.4): FEASIBILITY_AFFECTING and PREFERENCE_METHODOLOGY need SV + GA. PREFERENCE_WEIGHTS needs GA. PREFERENCE_INPUT_ACCEPTANCE needs Data Steward approval — on every line, including TEST/DEMO (TR-16 is separate from the PRODUCTION approvals). TEST_DEMO_CONFIG needs none.

## Audit

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/audit?entity=&entityId=&limit=` | newest first |
| GET | `/api/audit/verify` | recomputes the SHA-256 chain |
| GET | `/api/farms/:id/export` | data export bundle: every Decision Card, observation, rule set, rule change, role assignment, and the whole audit chain with its hash rule; writes nothing |

## Example (PowerShell)

```powershell
$h = @{ "x-user-id" = "U-DEMO-OPERATOR" }
$body = @{
  farmId = "FARM-DEMO"; cageId = "CAGE-DEMO-A"; decisionType = "FEEDING"
  options = @(
    @{ label = "Small";  parameters = @{ ration_kg_per_day = 700; demo_production_score = 55 } },
    @{ label = "Medium"; parameters = @{ ration_kg_per_day = 950; demo_production_score = 80 } }
  )
} | ConvertTo-Json -Depth 5
$card = Invoke-RestMethod -Method Post -Uri http://localhost:4000/api/decisions -Headers $h -ContentType "application/json" -Body $body
$card.outcome; $card.recommendation
```
