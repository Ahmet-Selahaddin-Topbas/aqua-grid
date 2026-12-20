/**
 * Data export: one JSON bundle with everything a reviewer needs to inspect a farm's records outside AQUA-GRID —
 * the full Decision Card of every decision, every observation (superseded ones included), rule sets and rule
 * changes, role assignments, and the whole hash-chained audit trail with the rule to re-verify it.
 * Read only: building the bundle writes nothing, not even an audit event.
 */
import { LABELS } from '@aqua-grid/domain';
import type { Repo } from '../db/repo.ts';
import type { DecisionService } from './decisions.ts';
import { notFound } from './errors.ts';
import type { GovernanceService } from './governance.ts';

export const EXPORT_FORMAT = 'aqua-grid-export/1';

/** How each audit event's hash is formed; the exported verify script follows exactly this. */
export const AUDIT_HASH_RULE =
  'hash = SHA-256 hex of (prevHash + JSON.stringify({ at, actorId, entity, entityId, event, payload })), keys in that order, ' +
  'payload as stored; the first event has prevHash "GENESIS" and each later prevHash equals the hash before it.';

export function exportBundle(repo: Repo, decisions: DecisionService, governance: GovernanceService, farmId: string) {
  const farm = repo.farm(farmId);
  if (!farm) throw notFound('Farm');
  const rows = decisions.library({ farmId }).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  return {
    format: EXPORT_FORMAT,
    generatedAt: repo.now(),
    farm,
    notice: farm.isSynthetic
      ? `SYNTHETIC DEMO DATA. ${LABELS.syntheticMethod}. Values exercise software pathways only; they are not real farm data or scientific thresholds.`
      : null,
    decisions: rows.map((r) => ({ summary: r, card: decisions.card(r.id) })),
    observations: repo.observations(farmId),
    variables: repo.variables(),
    dataSources: repo.dataSources(),
    ruleSets: repo.ruleSets(farmId),
    ruleChanges: governance.list(farmId),
    roleAssignments: repo.roleAssignments(farmId),
    referenceValues: repo.referenceValues(farmId),
    audit: { hashRule: AUDIT_HASH_RULE, verification: repo.verifyAuditChain(), events: repo.auditChain() },
  };
}

export type ExportBundle = ReturnType<typeof exportBundle>;
