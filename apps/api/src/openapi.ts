/**
 * OpenAPI 3.1 description of the REST API. Request bodies are generated from the same Zod schemas the routes use
 * to validate input, so the document cannot drift from what the server accepts. A test checks that every
 * registered route is described here.
 */
import { z } from 'zod';
import {
  ApproveSchema,
  AttestationCreateSchema,
  ChooseSchema,
  DecisionCreateSchema,
  DetectionCreateSchema,
  ExecutionSchema,
  ExternalActionSchema,
  LearningNoteSchema,
  ObservationCreateSchema,
  OutcomeSchema,
  ReasonSchema,
  ReviseSchema,
  RoleAssignmentCreateSchema,
  RuleChangeCreateSchema,
} from '@aqua-grid/domain';

interface Op {
  method: 'get' | 'post';
  path: string;
  tag: string;
  summary: string;
  body?: z.ZodType;
  query?: string[];
  write?: boolean;
  created?: boolean;
}

const CsvImportSchema = z.object({ csv: z.string().min(1) });

export const OPERATIONS: Op[] = [
  { method: 'get', path: '/api/health', tag: 'System', summary: 'Service status, audit-chain check and LLM flag (off by default)' },
  { method: 'get', path: '/api/openapi.json', tag: 'System', summary: 'This OpenAPI document' },
  { method: 'get', path: '/api/meta', tag: 'System', summary: 'Labels, decision types, approval matrix, baseline profiles and method registry' },
  { method: 'get', path: '/api/users', tag: 'System', summary: 'Local demo accounts with their role assignments' },
  { method: 'get', path: '/api/variables', tag: 'Data', summary: 'Variable catalogue (units, unit-implied bounds, OPEN notes)' },
  { method: 'get', path: '/api/data-sources', tag: 'Data', summary: 'Data sources with quality status and synthetic flag' },
  { method: 'get', path: '/api/farms', tag: 'Farms', summary: 'Farms' },
  { method: 'get', path: '/api/farms/{id}', tag: 'Farms', summary: 'Farm with cages, rule sets and role assignments' },
  { method: 'get', path: '/api/farms/{id}/decision-types', tag: 'Farms', summary: 'Resolved decision-type profiles under a rule-set line', query: ['line'] },
  { method: 'get', path: '/api/farms/{id}/overview', tag: 'Farms', summary: 'Overview: summary figures, action queue, cage readings, maturity, recent decisions, readiness — all computed from records' },
  { method: 'get', path: '/api/farms/{id}/precheck', tag: 'Decisions', summary: 'Workspace pre-check: critical inputs, capacity, applicable checks and methods. Persists nothing.', query: ['decisionType', 'cageId', 'line'] },
  { method: 'get', path: '/api/farms/{id}/reference-values', tag: 'Governance', summary: 'Reference values (read only; created only by activating an approved SET_CAPACITY change)' },
  { method: 'get', path: '/api/farms/{id}/readiness', tag: 'Governance', summary: 'PRODUCTION deployment readiness computed from governance records' },
  { method: 'get', path: '/api/farms/{id}/reports/monthly', tag: 'Reporting', summary: 'Monthly Farm Performance; categories kept separate, no combined score', query: ['month'] },
  { method: 'get', path: '/api/farms/{id}/observations', tag: 'Data', summary: 'Current observations with six-check validation', query: ['cageId'] },
  { method: 'post', path: '/api/observations', tag: 'Data', summary: 'Record an observation (Operator or Data Steward). A correction is a new observation with supersedesId.', body: ObservationCreateSchema, write: true, created: true },
  { method: 'post', path: '/api/farms/{id}/observations/import', tag: 'Data', summary: 'Import CSV; each row validated and reported', body: CsvImportSchema, write: true },
  { method: 'get', path: '/api/observations/{id}', tag: 'Data', summary: 'Observation provenance: source, derivation, correction chain, validation, audit' },
  { method: 'get', path: '/api/farms/{id}/detections', tag: 'Data', summary: 'Microplastic detection records' },
  { method: 'post', path: '/api/detections', tag: 'Data', summary: 'Record a detection result (adapter / manual input). No model, no threshold.', body: DetectionCreateSchema, write: true, created: true },
  { method: 'post', path: '/api/decisions', tag: 'Decisions', summary: 'Start a decision: validate, assess modules, run the engine, persist, return the Decision Card', body: DecisionCreateSchema, write: true, created: true },
  { method: 'get', path: '/api/decisions', tag: 'Decisions', summary: 'Decision Library', query: ['farmId', 'cageId', 'decisionType', 'outcome', 'status', 'from', 'to', 'ruleSetVersion'] },
  { method: 'get', path: '/api/decisions/{id}', tag: 'Decisions', summary: 'Decision Card' },
  { method: 'post', path: '/api/decisions/{id}/rerun', tag: 'Decisions', summary: 'Re-run a HOLD decision on current data as a new, linked decision', write: true, created: true },
  { method: 'post', path: '/api/decisions/{id}/approve', tag: 'Human actions', summary: 'H1 APPROVE the recommendation (acknowledgements enforced)', body: ApproveSchema, write: true },
  { method: 'post', path: '/api/decisions/{id}/revise', tag: 'Human actions', summary: 'H2/H3 REVISE — revalidated; RED refused (H4)', body: ReviseSchema, write: true },
  { method: 'post', path: '/api/decisions/{id}/reject', tag: 'Human actions', summary: 'H7 REJECT — only when a recommendation exists; reason required', body: ReasonSchema, write: true },
  { method: 'post', path: '/api/decisions/{id}/choose', tag: 'Human actions', summary: 'H5 CHOOSE_WITHOUT_RANKING from FEASIBLE_UNRANKED, revalidated', body: ChooseSchema, write: true },
  { method: 'post', path: '/api/decisions/{id}/close-no-selection', tag: 'Human actions', summary: 'H8 CLOSE_NO_SELECTION', body: ReasonSchema, write: true },
  { method: 'post', path: '/api/decisions/{id}/external-actions', tag: 'Human actions', summary: 'H6 external action after HOLD / NO_FEASIBLE_OPTION; verdict unchanged', body: ExternalActionSchema, write: true },
  { method: 'post', path: '/api/decisions/{id}/execution', tag: 'After decision', summary: 'Record execution and any deviation', body: ExecutionSchema, write: true },
  { method: 'post', path: '/api/decisions/{id}/outcome', tag: 'After decision', summary: 'Record the actual outcome (expected effect not estimated)', body: OutcomeSchema, write: true },
  { method: 'post', path: '/api/decisions/{id}/learning-notes', tag: 'After decision', summary: 'Learning note; never changes rules by itself', body: LearningNoteSchema, write: true },
  { method: 'get', path: '/api/farms/{id}/rule-sets', tag: 'Governance', summary: 'All rule-set versions' },
  { method: 'get', path: '/api/rule-sets/{id}', tag: 'Governance', summary: 'Rule-set version with lineage and approval display' },
  { method: 'get', path: '/api/farms/{id}/rule-changes', tag: 'Governance', summary: 'Rule changes with status and approval display' },
  { method: 'get', path: '/api/rule-changes/{id}', tag: 'Governance', summary: 'One rule change' },
  { method: 'post', path: '/api/rule-changes', tag: 'Governance', summary: 'Request a rule change; type and required approvals are derived by the server', body: RuleChangeCreateSchema, write: true, created: true },
  { method: 'post', path: '/api/rule-changes/{id}/scientific-validation', tag: 'Governance', summary: 'Qualified Specialist validation (≠ requester)', body: AttestationCreateSchema, write: true },
  { method: 'post', path: '/api/rule-changes/{id}/governance-approval', tag: 'Governance', summary: 'Independent Authorised Approver approval (≠ requester, class covered)', body: AttestationCreateSchema, write: true },
  { method: 'post', path: '/api/rule-changes/{id}/data-steward-approval', tag: 'Governance', summary: 'Data Steward approval for preference-input acceptance (TR-16)', body: AttestationCreateSchema, write: true },
  { method: 'post', path: '/api/rule-changes/{id}/activate', tag: 'Governance', summary: 'Activate once the required approvals exist; creates a new rule-set version', write: true },
  { method: 'get', path: '/api/farms/{id}/role-assignments', tag: 'Governance', summary: 'Role assignments' },
  { method: 'post', path: '/api/role-assignments', tag: 'Governance', summary: 'Assign a role (Manager only)', body: RoleAssignmentCreateSchema, write: true, created: true },
  { method: 'get', path: '/api/audit', tag: 'Audit', summary: 'Audit events, newest first', query: ['entity', 'entityId', 'limit'] },
  { method: 'get', path: '/api/audit/verify', tag: 'Audit', summary: 'Recompute the SHA-256 hash chain' },
  { method: 'get', path: '/api/farms/{id}/export', tag: 'Audit', summary: 'Data export: every Decision Card, observation, rule set, rule change and role assignment, plus the whole audit chain with its hash rule. Writes nothing.' },
];

const errorSchema = {
  type: 'object',
  properties: { error: { type: 'string' }, message: { type: 'string' }, details: {} },
  required: ['error', 'message'],
};

export function openApiDocument() {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const op of OPERATIONS) {
    const params = [
      ...(op.path.includes('{id}') ? [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }] : []),
      ...(op.query ?? []).map((q) => ({ name: q, in: 'query', required: false, schema: { type: 'string' } })),
      ...(op.write ? [{ name: 'x-user-id', in: 'header', required: true, schema: { type: 'string' }, description: 'Acting local demo account (not authentication; see OPEN_REQUIREMENTS D-AUTH)' }] : []),
    ];
    const responses: Record<string, unknown> = {
      [op.created ? '201' : '200']: { description: 'OK', content: { 'application/json': { schema: {} } } },
      '400': { description: 'Invalid input', content: { 'application/json': { schema: errorSchema } } },
      '404': { description: 'Not found', content: { 'application/json': { schema: errorSchema } } },
    };
    if (op.write) {
      responses['401'] = { description: 'No or unknown acting user', content: { 'application/json': { schema: errorSchema } } };
      responses['403'] = { description: 'Role or independence rule refused', content: { 'application/json': { schema: errorSchema } } };
      responses['409'] = { description: 'State or rule conflict', content: { 'application/json': { schema: errorSchema } } };
    }
    paths[op.path] = {
      ...(paths[op.path] ?? {}),
      [op.method]: {
        tags: [op.tag],
        summary: op.summary,
        parameters: params,
        ...(op.body ? { requestBody: { required: true, content: { 'application/json': { schema: z.toJSONSchema(op.body, { io: 'input', unrepresentable: 'any' }) } } } } : {}),
        responses,
      },
    };
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'AQUA-GRID API',
      version: '0.2.0',
      description:
        'Deterministic, auditable decision support. Every number carries its provenance (dataStatus, synthetic flag, source, unit). DEMO data is synthetic. No external service is required.',
    },
    servers: [{ url: 'http://localhost:4000' }],
    paths,
  };
}
