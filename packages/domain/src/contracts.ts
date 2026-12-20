/**
 * Runtime validation schemas for API boundaries (Zod).
 */
import { z } from 'zod';
import {
  DATA_STATUSES,
  DECISION_TYPES,
  INPUT_FEEDS,
  MODULES,
  QUALITY_STATUSES,
  ROLES,
  CHANGE_CLASSES,
} from './enums.ts';

const isoDate = z.string().refine((s) => !Number.isNaN(Date.parse(s)), 'must be an ISO-8601 timestamp');

export const ObservationCreateSchema = z.object({
  farmId: z.string().min(1),
  cageId: z.string().min(1).nullable().default(null),
  variableCode: z.string().min(1),
  value: z.number().finite().nullable(),
  unit: z.string().min(1),
  observedAt: isoDate,
  sourceId: z.string().min(1),
  dataStatus: z.enum(DATA_STATUSES),
  qualityStatus: z.enum(QUALITY_STATUSES).default('UNCHECKED'),
  supersedesId: z.string().nullable().default(null),
});
export type ObservationCreate = z.infer<typeof ObservationCreateSchema>;

export const OptionCreateSchema = z.object({
  label: z.string().min(1).max(120),
  parameters: z.record(z.string(), z.number().finite()),
});

export const DecisionCreateSchema = z.object({
  farmId: z.string().min(1),
  cageId: z.string().nullable().default(null),
  decisionType: z.enum(DECISION_TYPES),
  ruleSetLine: z.string().min(1).optional(),
  options: z.array(OptionCreateSchema).max(20).default([]),
  detectionId: z.string().optional(),
});
export type DecisionCreate = z.infer<typeof DecisionCreateSchema>;

export const AckSchema = z.object({
  cautionAcknowledged: z.boolean().default(false),
  uncertaintyAcknowledged: z.boolean().default(false),
});

export const ApproveSchema = AckSchema.extend({ reason: z.string().max(2000).optional() });

export const ReviseSchema = AckSchema.extend({
  reason: z.string().min(3).max(2000),
  optionId: z.string().optional(),
  newOption: OptionCreateSchema.optional(),
}).refine((v) => Boolean(v.optionId) !== Boolean(v.newOption), {
  message: 'provide exactly one of optionId (H2) or newOption (H3)',
});

export const ReasonSchema = z.object({ reason: z.string().min(3).max(2000) });

export const ChooseSchema = AckSchema.extend({
  reason: z.string().min(3).max(2000),
  optionId: z.string().min(1),
});

export const ExternalActionSchema = z.object({
  action: z.string().min(3).max(2000),
  reason: z.string().min(3).max(2000),
  parameters: z.record(z.string(), z.number().finite()).optional(),
});

export const ExecutionSchema = z.object({
  executedParameters: z.record(z.string(), z.number().finite()).default({}),
  deviationNote: z.string().max(2000).nullable().default(null),
});

export const OutcomeSchema = z.object({
  summary: z.string().min(3).max(4000),
  values: z.record(z.string(), z.number().finite()).default({}),
  externalActionId: z.string().optional(),
});

export const LearningNoteSchema = z.object({
  text: z.string().min(3).max(4000),
  category: z.string().max(80).default('GENERAL'),
  proposesRuleChange: z.boolean().default(false),
});

const ThresholdSchema = z.object({
  checkId: z.string().min(1),
  module: z.enum(['ENVIRONMENT', 'QUALITY']),
  label: z.string().min(1),
  subject: z.union([
    z.object({ kind: z.literal('OBSERVATION'), variableCode: z.string().min(1) }),
    z.object({ kind: z.literal('OPTION_PARAMETER'), parameter: z.string().min(1) }),
  ]),
  direction: z.enum(['HIGH_IS_BAD', 'LOW_IS_BAD']),
  amberAt: z.number().finite(),
  redAt: z.number().finite(),
  unit: z.string().min(1),
  source: z.string().min(3),
  synthetic: z.boolean(),
});

export const RuleChangePayloadSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('ADD_THRESHOLD'), threshold: ThresholdSchema }),
  z.object({ kind: z.literal('SET_WEIGHTS'), weights: z.partialRecord(z.enum(MODULES), z.number().min(0)) }),
  z.object({ kind: z.literal('APPROVE_METHOD'), module: z.enum(MODULES), methodId: z.string().min(1) }),
  z.object({
    kind: z.literal('SET_INPUT_ACCEPTANCE'),
    decisionType: z.enum(DECISION_TYPES),
    variableCode: z.string().min(1),
    feeds: z.enum(INPUT_FEEDS),
    acceptedStatuses: z.array(z.enum(DATA_STATUSES)).min(1),
    methodReference: z.string().min(3),
  }),
  z.object({
    kind: z.literal('SET_CAPACITY'),
    value: z.number().positive(),
    unit: z.string().min(1),
    dataStatus: z.enum(['MEASURED', 'DERIVED']),
    citation: z.string().min(3),
    evidenceCode: z.string().nullable().default(null),
  }),
  z.object({
    kind: z.literal('SET_HEADROOM_RULE'),
    rule: z.object({
      amberBelowRatio: z.number(),
      redBelowRatio: z.number(),
      source: z.string().min(3),
      synthetic: z.boolean(),
    }),
  }),
]);

export const RuleChangeCreateSchema = z.object({
  farmId: z.string().min(1),
  targetRuleSetLine: z.string().min(1),
  payload: RuleChangePayloadSchema,
  rationale: z.string().min(3).max(4000),
  evidenceReferences: z.array(z.string()).default([]),
});

export const AttestationCreateSchema = z.object({
  verdict: z.enum(['APPROVED', 'REFUSED']),
  reference: z.string().min(1),
  evidenceReference: z.string().nullable().default(null),
  qualificationReference: z.string().nullable().default(null),
});

export const RoleAssignmentCreateSchema = z.object({
  userId: z.string().min(1),
  role: z.enum(ROLES),
  farmId: z.string().min(1),
  changeClasses: z.array(z.enum(CHANGE_CLASSES)).default([]),
  validTo: isoDate.nullable().default(null),
  independenceStatement: z.string().nullable().default(null),
  qualificationReference: z.string().nullable().default(null),
});

export const DetectionCreateSchema = z.object({
  farmId: z.string().min(1),
  sample: z.object({
    label: z.string().min(1),
    sampleType: z.string().min(1),
    quantity: z.number().positive().nullable().default(null),
    quantityUnit: z.string().nullable().default(null),
    collectedAt: isoDate,
  }),
  classes: z
    .array(z.object({ className: z.string().min(1), count: z.number().int().min(0), meanConfidence: z.number().min(0).max(1).nullable().default(null) }))
    .min(1),
  model: z.object({
    name: z.string().nullable().default(null),
    version: z.string().nullable().default(null),
    confidenceThreshold: z.number().min(0).max(1).nullable().default(null),
    calibrationStatus: z.string().nullable().default(null),
  }),
  sourceId: z.string().min(1),
});
