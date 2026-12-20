/** Thin API client. The acting user is a local demo account sent as x-user-id (no external identity provider). */

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: unknown,
  ) {
    super(message);
  }
}

const KEY = 'aqua-grid.user';
let currentUser: string | null = null;
try {
  currentUser = localStorage.getItem(KEY);
} catch {
  currentUser = null;
}

export function getUser(): string | null {
  return currentUser;
}

export function setUser(id: string | null): void {
  currentUser = id;
  try {
    if (id) localStorage.setItem(KEY, id);
    else localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable — keep in memory */
  }
}

/** True in the standalone build: the API runs inside this page (sql.js), with no server. */
export const STANDALONE = import.meta.env.VITE_STANDALONE === '1';

async function request<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  if (STANDALONE) {
    const { handle } = await import('./standalone/server.ts');
    const res = await handle(method, path, body, currentUser);
    if (res.status >= 400) {
      const d = (res.body ?? {}) as { error?: string; message?: string; details?: unknown };
      throw new ApiError(res.status, d.error ?? 'ERROR', d.message ?? 'Request failed', d.details ?? null);
    }
    return res.body as T;
  }
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (currentUser) headers['x-user-id'] = currentUser;
  const res = await fetch(path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const d = data ?? {};
    throw new ApiError(res.status, d.error ?? 'ERROR', d.message ?? res.statusText, d.details ?? null);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body: unknown = {}) => request<T>('POST', path, body),
};

// ---------------------------------------------------------------- response shapes used by the UI

export interface Farm {
  id: string;
  name: string;
  location: string | null;
  isSynthetic: boolean;
  defaultRuleSetLine: string;
}
export interface Cage {
  id: string;
  name: string;
  species: string | null;
}
export interface User {
  id: string;
  name: string;
  isSynthetic: boolean;
  roles: { role: string; farmId: string; changeClasses: string[] }[];
}
export interface Check {
  checkId: string;
  label: string;
  module: string;
  status: 'EVALUATED' | 'UNAVAILABLE';
  state: 'GREEN' | 'AMBER' | 'RED' | null;
  value: number | null;
  unit: string | null;
  reason: string;
  source: string | null;
  synthetic: boolean;
}
export interface Verdict {
  optionId: string;
  feasible: boolean;
  blockingChecks: Check[];
  cautions: Check[];
  constraintSummaries: Record<string, { state: string | null; completeness: string; display: string; unavailableChecks: string[] }>;
  scores: Record<string, number>;
  combinedScore: number | null;
  rank: number | null;
}
export interface CardOption {
  id: string;
  key: string;
  label: string;
  parameters: Record<string, number>;
  origin: string;
  verdict: Verdict | null;
  modules: Record<string, Record<string, unknown> & { kind: string; status: string; checks?: Check[] }>;
}
export interface ApprovalRow {
  kind: string;
  status: string;
  by: string | null;
  at: string | null;
  reference: string | null;
}
export interface DecisionCard {
  decision: {
    id: string;
    decisionType: string;
    title: string;
    maturity: string;
    farm: { id: string; name: string; isSynthetic: boolean };
    cage: { id: string; name: string } | null;
    createdAt: string;
    createdBy: string;
    labels: string[];
  };
  status: string;
  stateHistory: { status: string; at: string; actorId: string | null; note: string | null }[];
  lifecycle: { taken: string[]; current: string; next: string[]; terminal: boolean };
  rerun: { of: string | null; by: string | null };
  outcome: string;
  recommendation: { optionId: string; label: string } | null;
  noRecommendationNote: string | null;
  engine: {
    holdReasons: string[];
    rankingSet: string[];
    weightsUsed: Record<string, number> | null;
    rankingNote: string;
    rulesFired: { rule: string; detail: string }[];
    ruleSetVersion: number;
    ruleSetLabel: string;
  };
  options: CardOption[];
  inputs: { observationId: string; variableCode: string; value: number | null; unit: string; dataStatus: string; qualityStatus: string; observedAt: string; ageHours: number; isSynthetic: boolean }[];
  criticalItems: {
    failures: { variableCode: string; reasons: string[] }[];
    acceptedNonMeasured: { variableCode: string; dataStatus: string; chainUncertainty: string[]; feeds: string; approvalReference: string | null }[];
    usedObservationIds: string[];
    requiresUncertaintyAcknowledgement: boolean;
  };
  capacity: { verified: boolean; reason: string };
  profile: {
    moduleRoles: { module: string; priority: string; effect: string; source: string }[];
    capacityDependency: string;
    profileSource: string;
    maturityReasons: string[];
  };
  detection: unknown;
  expectedEffects: { available: boolean; note: string };
  economicComparison: { optionId: string; label: string; value: number; unit: string; methodId: string; usedForRanking: boolean }[];
  acknowledgements: { cautionRequiredForOptionIds: string[]; uncertaintyRequired: boolean };
  ruleSet: { id: string; line: string; version: number; label: string; weights: Record<string, number> | null };
  governanceHistory: {
    version: number;
    label: string;
    createdAt: string;
    note: string;
    change: { id: string; changeType: string; summary: string; requestedBy: string; approvals: ApprovalRow[] } | null;
  }[];
  explanation: { text: string; generator: string; traceHash: string } | null;
  humanActions: {
    id: string;
    type: string;
    actorId: string;
    at: string;
    optionId: string | null;
    reason: string | null;
    recheck: { feasible: boolean; reasons: string[] } | null;
    cautionAcknowledged: boolean;
    uncertaintyAcknowledged: boolean;
    label: string | null;
  }[];
  executions: { id: string; at: string; actorId: string; executedParameters: Record<string, number>; deviationNote: string | null }[];
  outcomes: { id: string; at: string; summary: string; values: Record<string, number>; externalActionId: string | null }[];
  evaluations: { id: string; note: string }[];
  learningNotes: { id: string; at: string; text: string; proposesRuleChange: boolean }[];
  externalActions: { id: string; at: string; action: string; reason: string; label: string; posthoc: { note: string; feasibleUnderCurrentRules: boolean; reasons: string[] } | null }[];
  allowedActions: string[];
}
export interface LibraryRow {
  id: string;
  cageId: string | null;
  decisionType: string;
  createdAt: string;
  outcome: string;
  status: string;
  ruleSet: string;
  ruleSetLabel: string;
  isSynthetic: boolean;
  externalActions: number;
  rerunOf: string | null;
  rerunBy: string | null;
  cageName?: string | null;
}
