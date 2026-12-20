# Data model

The schema is in `database/migrations/001_init.sql`. It is applied by `npm run db:migrate` and tracked in `schema_migration`.

## Architecture tables (29)

| Group | Tables |
| --- | --- |
| Context | farm, cage, harvest_lot, sample, user, role_assignment |
| Registry | decision_type, module_role, variable, data_source |
| Data | observation |
| Governance | rule_change, reference_value, scientific_validation, governance_approval, rule_set, critical_item_policy |
| Decision records | decision, decision_option, engine_result, module_result, explanation |
| Workflow | human_action, execution, external_action, outcome, evaluation, learning_note |
| Audit | audit_event |

## Supporting tables (3)

| Table | Why it exists |
| --- | --- |
| `decision_state_event` | The decision lifecycle (14 states) is an append-only event stream. The current status is the latest event, so `decision` is never updated. |
| `data_steward_approval` | The Data Steward attestation for PREFERENCE_INPUT_ACCEPTANCE (TR-16). It is a different authority from scientific validation and governance approval, so it gets its own table. |
| `detection_result` | Microplastic detection output linked to a `sample` (classes, counts, mean confidence, model metadata). Assessment only. |

## Append-only enforcement

`BEFORE UPDATE` and `BEFORE DELETE` triggers raise `append-only table: <name>` on:

observation, reference_value, rule_change, scientific_validation, governance_approval, rule_set, critical_item_policy, role_assignment, decision, decision_option, module_result, engine_result, explanation, human_action, execution, outcome, evaluation, learning_note, external_action, audit_event, decision_state_event, data_steward_approval, detection_result.

Consequences:

- **Corrections** are new observations with `supersedes_id`. The old value stays.
- **Rule changes** become active by inserting a new `rule_set` version (`produced_by_change_id`). Old versions stay, and every decision references the exact version it used.
- **Role ends** are represented by `valid_to` on a new assignment. Existing rows are not edited.

## Audit chain

Each `audit_event` stores `prev_hash` and `hash = SHA-256(prev_hash + JSON{at, actorId, entity, entityId, event, payload})`, starting from `GENESIS`. `GET /api/audit/verify` recomputes the chain.

## Provenance fields

- `observation`: `data_status` (MEASURED / DERIVED / ESTIMATED / PROXY), `quality_status`, `source_id`, `is_synthetic`, `derivation_json` (method reference, source observation IDs, time).
- `decision`: `rule_set_id`, `rule_set_line`, `rule_set_version`, `rule_set_label`, `maturity`, `context_snapshot_json` (resolved profile, critical-item report, inputs used with age, capacity status, detection).
- `human_action`: `engine_result_id`, `rule_set_version`, `recheck_json`, `caution_acknowledged`, `uncertainty_acknowledged`.

There is no `self_activated_rule` field. Provenance is the change record (requested_by) plus the attestation rows (validated_by, approved_by).
