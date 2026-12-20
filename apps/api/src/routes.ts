/**
 * The API as one framework-neutral route table. Fastify registers it for the REST server (app.ts); the standalone
 * panel (apps/web/src/standalone) dispatches the same table in the browser. One set of handlers, one set of
 * validation schemas, one error mapping: the two runtimes cannot drift apart.
 */
import { z, ZodError } from 'zod';
import {
  ApproveSchema,
  AttestationCreateSchema,
  BASELINE_PROFILES,
  ChooseSchema,
  DECISION_TYPES,
  DecisionCreateSchema,
  DetectionCreateSchema,
  ExecutionSchema,
  ExternalActionSchema,
  LABELS,
  LearningNoteSchema,
  ObservationCreateSchema,
  OutcomeSchema,
  ReasonSchema,
  ReviseSchema,
  RoleAssignmentCreateSchema,
  RuleChangeCreateSchema,
  checklistOpenItems,
  resolveProfile,
} from '@aqua-grid/domain';
import { APPROVAL_MATRIX, GovernanceError } from '@aqua-grid/governance';
import { DecisionTypeNotRunnableError } from '@aqua-grid/decision-engine';
import { LOAD_METHODS, PREFERENCE_METHODS } from '@aqua-grid/modules';
import type { Repo } from './db/repo.ts';
import { openApiDocument } from './openapi.ts';
import { DataService } from './services/data.ts';
import { DecisionService } from './services/decisions.ts';
import { HttpError, notFound } from './services/errors.ts';
import { GovernanceService, governanceHistoryForRuleSet } from './services/governance.ts';
import { overview } from './services/overview.ts';
import { exportBundle } from './services/export.ts';
import { monthlyReport } from './services/report.ts';

export interface RouteRequest {
  params: Record<string, string>;
  query: Record<string, string | undefined>;
  body: unknown;
  /** The acting user, already checked to exist for every non-GET route. */
  actorId: string | null;
}

export interface RouteResult {
  status: number;
  body: unknown;
}

export interface Route {
  method: 'get' | 'post';
  /** Fastify-style path with :id parameters. */
  path: string;
  handler: (req: RouteRequest) => unknown;
  /** 201 instead of 200 on success. */
  created?: boolean;
}

export interface Services {
  repo: Repo;
  decisions: DecisionService;
  governance: GovernanceService;
  data: DataService;
}

export function buildServices(repo: Repo): Services {
  return { repo, decisions: new DecisionService(repo), governance: new GovernanceService(repo), data: new DataService(repo) };
}

const GOVERNANCE_CODES_403 = new Set([
  'NOT_OPERATOR', 'CANNOT_REQUEST', 'REQUESTER_CANNOT_VALIDATE', 'NOT_QUALIFIED_SPECIALIST', 'REQUESTER_CANNOT_APPROVE',
  'NO_VALID_APPROVER_ASSIGNMENT', 'NOT_DATA_STEWARD', 'CANNOT_ACTIVATE', 'NOT_MANAGER', 'CANNOT_RECORD_DATA', 'CANNOT_WRITE_NOTE',
]);

/** Map any thrown error to the HTTP status and JSON body both runtimes return. */
export function errorResponse(err: unknown): RouteResult & { internal: boolean } {
  if (err instanceof ZodError) return { status: 400, body: { error: 'VALIDATION_ERROR', message: 'Invalid input', details: err.issues }, internal: false };
  if (err instanceof HttpError) return { status: err.statusCode, body: { error: err.code, message: err.message, details: err.details }, internal: false };
  if (err instanceof GovernanceError) return { status: GOVERNANCE_CODES_403.has(err.code) ? 403 : 409, body: { error: err.code, message: err.message }, internal: false };
  if (err instanceof DecisionTypeNotRunnableError) return { status: 409, body: { error: 'DECISION_TYPE_DESIGNED', message: err.message, details: err.reasons }, internal: false };
  const e = err as { statusCode?: number; message?: string; code?: string };
  if (e.statusCode && e.statusCode < 500) return { status: e.statusCode, body: { error: e.code ?? 'BAD_REQUEST', message: e.message }, internal: false };
  return { status: 500, body: { error: 'INTERNAL', message: e.message ?? 'Internal error' }, internal: true };
}

/** Every write needs a known acting user before the body is even parsed. */
export function resolveActor(repo: Repo, header: unknown): string {
  if (typeof header !== 'string' || !header) throw new HttpError(401, 'NO_USER', 'Select a user (x-user-id header).');
  if (!repo.user(header)) throw new HttpError(401, 'UNKNOWN_USER', `Unknown user ${header}.`);
  return header;
}

export function buildRoutes(s: Services, env: { llmExplanationEnabled: boolean }): Route[] {
  const { repo, decisions, governance, data } = s;
  const parse = <T extends z.ZodType>(schema: T, v: unknown): z.infer<T> => schema.parse(v ?? {});
  const who = (r: RouteRequest) => r.actorId as string;
  const routes: Route[] = [];
  const get = (path: string, handler: Route['handler']) => routes.push({ method: 'get', path, handler });
  const post = (path: string, handler: Route['handler'], created = false) => routes.push({ method: 'post', path, handler, created });

  // ------------------------------------------------------------ system
  get('/api/health', () => ({
    status: 'ok',
    name: 'AQUA-GRID',
    auditChain: repo.verifyAuditChain(),
    llmExplanationEnabled: env.llmExplanationEnabled,
    note: 'Deterministic engine. No external service is required.',
  }));
  get('/api/openapi.json', () => openApiDocument());
  get('/api/meta', () => ({
    labels: LABELS,
    decisionTypes: DECISION_TYPES,
    approvalMatrix: APPROVAL_MATRIX,
    baselineProfiles: Object.values(BASELINE_PROFILES).map((p) => ({ ...resolveProfile(p), openItems: checklistOpenItems(p.checklist) })),
    methods: {
      preference: Object.values(PREFERENCE_METHODS).map(({ compute: _c, ...m }) => m),
      load: Object.values(LOAD_METHODS).map(({ compute: _c, ...m }) => m),
      npPressure: [],
      npPressureNote: 'No sourced N/P pressure method exists (O-6). N/P pressure is always UNAVAILABLE.',
    },
  }));
  get('/api/users', () =>
    repo.users().map((u) => ({ ...u, roles: repo.roleAssignments().filter((r) => r.userId === u.id).map((r) => ({ role: r.role, farmId: r.farmId, changeClasses: r.changeClasses, validTo: r.validTo })) })),
  );
  get('/api/variables', () => repo.variables());
  get('/api/data-sources', () => repo.dataSources());

  // ------------------------------------------------------------ farms
  get('/api/farms', () => repo.farms());
  get('/api/farms/:id', (r) => {
    const farm = repo.farm(r.params.id!);
    if (!farm) throw notFound('Farm');
    return { ...farm, cages: repo.cages(farm.id), ruleSets: repo.ruleSets(farm.id), roleAssignments: repo.roleAssignments(farm.id) };
  });
  get('/api/farms/:id/decision-types', (r) => {
    const farm = repo.farm(r.params.id!);
    if (!farm) throw notFound('Farm');
    const rs = repo.latestRuleSet(farm.id, r.query.line ?? farm.defaultRuleSetLine);
    if (!rs) throw notFound('Rule set line');
    return DECISION_TYPES.map((code) => {
      const p = resolveProfile(repo.profileFor(code, rs));
      return { ...p, openItems: checklistOpenItems(p.checklist), ruleSet: { line: rs.line, version: rs.version, label: rs.label } };
    });
  });
  get('/api/farms/:id/overview', (r) => overview(repo, decisions, governance, r.params.id!));
  get('/api/farms/:id/precheck', (r) => {
    const decisionType = z.enum(DECISION_TYPES).parse(r.query.decisionType);
    return decisions.precheck(r.params.id!, decisionType, r.query.cageId || null, r.query.line || undefined);
  });
  get('/api/farms/:id/reference-values', (r) => {
    if (!repo.farm(r.params.id!)) throw notFound('Farm');
    return repo.referenceValues(r.params.id!).map((v) => ({
      ...v,
      note: 'Reference values are created only by activating an approved SET_CAPACITY rule change (no direct write endpoint).',
    }));
  });
  get('/api/farms/:id/readiness', (r) => governance.productionReadiness(r.params.id!));
  get('/api/farms/:id/reports/monthly', (r) => monthlyReport(repo, r.params.id!, r.query.month ?? repo.now().slice(0, 7)));

  // ------------------------------------------------------------ data & validation
  get('/api/farms/:id/observations', (r) => data.view(r.params.id!, r.query.cageId ?? null));
  post('/api/observations', (r) => data.record(parse(ObservationCreateSchema, r.body), who(r)), true);
  post('/api/farms/:id/observations/import', (r) => data.importCsv(r.params.id!, parse(z.object({ csv: z.string().min(1) }), r.body).csv, who(r)));
  get('/api/observations/:id', (r) => data.provenance(r.params.id!));
  get('/api/farms/:id/detections', (r) => data.detections(r.params.id!));
  post('/api/detections', (r) => data.recordDetection(parse(DetectionCreateSchema, r.body), who(r)), true);

  // ------------------------------------------------------------ decisions
  post('/api/decisions', (r) => decisions.card(decisions.start(parse(DecisionCreateSchema, r.body), who(r))), true);
  get('/api/decisions', (r) => {
    const f = r.query;
    return decisions.library({
      farmId: f.farmId, cageId: f.cageId, decisionType: f.decisionType, outcome: f.outcome, status: f.status, from: f.from, to: f.to,
      ruleSetVersion: f.ruleSetVersion ? Number(f.ruleSetVersion) : undefined,
    });
  });
  get('/api/decisions/:id', (r) => decisions.card(r.params.id!));
  post('/api/decisions/:id/rerun', (r) => decisions.card(decisions.rerun(r.params.id!, who(r))), true);

  const action = <T extends z.ZodType>(path: string, schema: T, fn: (id: string, body: z.infer<T>, actorId: string) => unknown) =>
    post(`/api/decisions/:id/${path}`, (r) => {
      const extra = fn(r.params.id!, parse(schema, r.body), who(r));
      return { ...(typeof extra === 'string' ? { createdId: extra } : {}), card: decisions.card(r.params.id!) };
    });
  action('approve', ApproveSchema, (id, b, a) => decisions.approve(id, b, a));
  action('revise', ReviseSchema, (id, b, a) => decisions.revise(id, b, a));
  action('reject', ReasonSchema, (id, b, a) => decisions.reject(id, b, a));
  action('choose', ChooseSchema, (id, b, a) => decisions.choose(id, b, a));
  action('close-no-selection', ReasonSchema, (id, b, a) => decisions.closeNoSelection(id, b, a));
  action('external-actions', ExternalActionSchema, (id, b, a) => decisions.externalAction(id, b, a));
  action('execution', ExecutionSchema, (id, b, a) => decisions.execution(id, b, a));
  action('outcome', OutcomeSchema, (id, b, a) => decisions.outcome(id, b, a));
  action('learning-notes', LearningNoteSchema, (id, b, a) => decisions.learningNote(id, b, a));

  // ------------------------------------------------------------ governance
  get('/api/farms/:id/rule-sets', (r) => repo.ruleSets(r.params.id!));
  get('/api/rule-sets/:id', (r) => {
    const rs = repo.ruleSet(r.params.id!);
    if (!rs) throw notFound('Rule set');
    return { ...rs, history: governanceHistoryForRuleSet(repo, rs) };
  });
  get('/api/farms/:id/rule-changes', (r) => governance.list(r.params.id!));
  get('/api/rule-changes/:id', (r) => governance.get(r.params.id!));
  post('/api/rule-changes', (r) => governance.request(parse(RuleChangeCreateSchema, r.body), who(r)), true);
  post('/api/rule-changes/:id/scientific-validation', (r) => governance.attest(r.params.id!, 'SCIENTIFIC_VALIDATION', parse(AttestationCreateSchema, r.body), who(r)));
  post('/api/rule-changes/:id/governance-approval', (r) => governance.attest(r.params.id!, 'GOVERNANCE_APPROVAL', parse(AttestationCreateSchema, r.body), who(r)));
  post('/api/rule-changes/:id/data-steward-approval', (r) => governance.attest(r.params.id!, 'DATA_STEWARD_APPROVAL', parse(AttestationCreateSchema, r.body), who(r)));
  post('/api/rule-changes/:id/activate', (r) => governance.activate(r.params.id!, who(r)));
  get('/api/farms/:id/role-assignments', (r) => repo.roleAssignments(r.params.id!));
  post('/api/role-assignments', (r) => governance.assignRole(parse(RoleAssignmentCreateSchema, r.body), who(r)), true);

  // ------------------------------------------------------------ audit
  get('/api/audit', (r) => repo.auditEvents({ entity: r.query.entity, entityId: r.query.entityId, limit: r.query.limit ? Number(r.query.limit) : 200 }));
  get('/api/audit/verify', () => repo.verifyAuditChain());
  get('/api/farms/:id/export', (r) => exportBundle(repo, decisions, governance, r.params.id!));

  return routes;
}

/** Match a request path against the table (used by the browser dispatcher; Fastify does its own matching). */
export function matchRoute(routes: Route[], method: string, pathname: string): { route: Route; params: Record<string, string> } | null {
  const parts = pathname.split('/').filter(Boolean);
  for (const route of routes) {
    if (route.method !== method.toLowerCase()) continue;
    const rp = route.path.split('/').filter(Boolean);
    if (rp.length !== parts.length) continue;
    const params: Record<string, string> = {};
    let ok = true;
    for (let i = 0; i < rp.length; i++) {
      const seg = rp[i]!;
      if (seg.startsWith(':')) params[seg.slice(1)] = decodeURIComponent(parts[i]!);
      else if (seg !== parts[i]) {
        ok = false;
        break;
      }
    }
    if (ok) return { route, params };
  }
  return null;
}

/** Dispatch one request through the table: auth, handler, status and error mapping — shared by both runtimes. */
export function dispatch(routes: Route[], repo: Repo, req: { method: string; url: string; body?: unknown; userHeader?: unknown }): RouteResult {
  const u = new URL(req.url, 'http://local');
  const m = matchRoute(routes, req.method, u.pathname);
  if (!m) return { status: 404, body: { error: 'NOT_FOUND', message: `No route ${req.method} ${u.pathname}` } };
  try {
    const actorId = m.route.method === 'get' ? null : resolveActor(repo, req.userHeader);
    const body = m.route.handler({ params: m.params, query: Object.fromEntries(u.searchParams), body: req.body, actorId });
    return { status: m.route.created ? 201 : 200, body };
  } catch (e) {
    const r = errorResponse(e);
    if (r.internal) console.error(e);
    return { status: r.status, body: r.body };
  }
}
