/**
 * Controlled vocabularies of AQUA-GRID.
 * Source: Architecture Review v0.3.3 (§1.3, §3, §4.2, §5, §7) and Governance Memo v0.4.
 */

export const DECISION_TYPES = ['FEEDING', 'MARINE_CAPACITY_NP', 'VALUE_CREATION', 'MICROPLASTIC_QUALITY'] as const;
export type DecisionTypeCode = (typeof DECISION_TYPES)[number];

export const MODULES = ['PRODUCTION', 'ENVIRONMENT', 'QUALITY', 'ECONOMY'] as const;
export type ModuleCode = (typeof MODULES)[number];

/** Analysis priority — independent of decision effect (TR-8). */
export const ANALYSIS_PRIORITIES = ['PRIMARY', 'SUPPORTING', 'NONE'] as const;
export type AnalysisPriority = (typeof ANALYSIS_PRIORITIES)[number];

/** Decision effect — independent of analysis priority (TR-8). */
export const DECISION_EFFECTS = ['CONSTRAINT', 'PREFERENCE', 'CONTEXT', 'NOT_APPLICABLE', 'OPEN'] as const;
export type DecisionEffect = (typeof DECISION_EFFECTS)[number];

/** Decision-type maturity (TR-11, D-3). */
export const MATURITY_STATES = ['DESIGNED', 'ASSESSMENT_ONLY', 'ACTIVE'] as const;
export type MaturityState = (typeof MATURITY_STATES)[number];

/** NOT_CRITICAL ≠ NOT_APPLICABLE: a NOT_CRITICAL capacity check is still applicable and counts toward completeness. */
export const CAPACITY_DEPENDENCIES = ['CRITICAL', 'NOT_CRITICAL', 'NOT_APPLICABLE', 'OPEN'] as const;
export type CapacityDependency = (typeof CAPACITY_DEPENDENCIES)[number];

export const DATA_STATUSES = ['MEASURED', 'DERIVED', 'ESTIMATED', 'PROXY'] as const;
export type DataStatus = (typeof DATA_STATUSES)[number];

export const QUALITY_STATUSES = ['VALID', 'SUSPECT', 'INVALID', 'UNCHECKED'] as const;
export type QualityStatus = (typeof QUALITY_STATUSES)[number];

export const CONSTRAINT_STATES = ['GREEN', 'AMBER', 'RED'] as const;
export type ConstraintState = (typeof CONSTRAINT_STATES)[number];

export const COMPLETENESS = ['COMPLETE', 'PARTIAL', 'NONE'] as const;
export type Completeness = (typeof COMPLETENESS)[number];

export const MODULE_RESULT_STATUSES = ['OK', 'UNAVAILABLE', 'NOT_APPLICABLE', 'INFORMATIONAL'] as const;
export type ModuleResultStatus = (typeof MODULE_RESULT_STATUSES)[number];

/** Engine outcomes are separate from human-action statuses. */
export const ENGINE_OUTCOMES = [
  'RECOMMEND',
  'HOLD',
  'NO_FEASIBLE_OPTION',
  'FEASIBLE_UNRANKED',
  'ASSESSMENT_RECORDED',
] as const;
export type EngineOutcome = (typeof ENGINE_OUTCOMES)[number];

/** The 14 lifecycle state names of Architecture v0.3.3 §7.1. */
export const DECISION_STATUSES = [
  'DRAFT',
  'HOLD',
  'VALIDATED',
  'EVALUATED',
  'RECOMMENDED',
  'FEASIBLE_UNRANKED',
  'CHOSEN_WITHOUT_RANKING',
  'CLOSED_NO_SELECTION',
  'APPROVED',
  'REVISED',
  'REJECTED',
  'EXECUTED',
  'OUTCOME_RECORDED',
  'CLOSED',
] as const;
export type DecisionStatus = (typeof DECISION_STATUSES)[number];

export const HUMAN_ACTION_TYPES = [
  'APPROVE',
  'REVISE',
  'REJECT',
  'CHOOSE_WITHOUT_RANKING',
  'CLOSE_NO_SELECTION',
] as const;
export type HumanActionType = (typeof HUMAN_ACTION_TYPES)[number];

export const ROLES = [
  'OPERATOR',
  'DATA_STEWARD',
  'QUALIFIED_SPECIALIST',
  'INDEPENDENT_AUTHORISED_APPROVER',
  'MANAGER',
  'REVIEWER',
] as const;
export type Role = (typeof ROLES)[number];

/** Change types of the conditional approval matrix (Memo v0.4 §11.2, Architecture §6). */
export const CHANGE_TYPES = [
  'FEASIBILITY_AFFECTING',
  'PREFERENCE_METHODOLOGY',
  'PREFERENCE_WEIGHTS',
  'PREFERENCE_INPUT_ACCEPTANCE',
  'TEST_DEMO_CONFIG',
] as const;
export type ChangeType = (typeof CHANGE_TYPES)[number];

export const CHANGE_CLASSES = ['FEASIBILITY', 'RECOMMENDATION', 'NONE'] as const;
export type ChangeClass = (typeof CHANGE_CLASSES)[number];

export const APPROVAL_KINDS = ['SCIENTIFIC_VALIDATION', 'GOVERNANCE_APPROVAL', 'DATA_STEWARD_APPROVAL'] as const;
export type ApprovalKind = (typeof APPROVAL_KINDS)[number];

export const APPROVAL_DISPLAY_STATUSES = [
  'REQUIRED_COMPLETED',
  'REQUIRED_MISSING',
  'REQUIRED_REFUSED',
  'NOT_REQUIRED',
] as const;
export type ApprovalDisplayStatus = (typeof APPROVAL_DISPLAY_STATUSES)[number];

export const ATTESTATION_VERDICTS = ['APPROVED', 'REFUSED'] as const;
export type AttestationVerdict = (typeof ATTESTATION_VERDICTS)[number];

export const RULE_SET_LABELS = ['PRODUCTION', 'TEST', 'DEMO'] as const;
export type RuleSetLabel = (typeof RULE_SET_LABELS)[number];

export const RULE_CHANGE_STATUSES = ['REQUESTED', 'VALIDATED', 'APPROVED', 'ACTIVE', 'REFUSED', 'WITHDRAWN'] as const;
export type RuleChangeStatus = (typeof RULE_CHANGE_STATUSES)[number];

export const INPUT_FEEDS = ['CONSTRAINT', 'PREFERENCE', 'CONTEXT'] as const;
export type InputFeeds = (typeof INPUT_FEEDS)[number];

export const CHECKLIST_STATUSES = ['DEFINED', 'OPEN'] as const;
export type ChecklistStatus = (typeof CHECKLIST_STATUSES)[number];

export const VALIDATION_CHECKS = [
  'MISSING',
  'UNIT',
  'RANGE',
  'TIMESTAMP',
  'SOURCE_QUALITY',
  'CROSS_VARIABLE',
] as const;
export type ValidationCheck = (typeof VALIDATION_CHECKS)[number];

export const DATA_SOURCE_TYPES = ['SENSOR', 'MANUAL', 'LAB', 'EXTERNAL_API', 'PROTOTYPE_MODEL', 'DEMO'] as const;
export type DataSourceType = (typeof DATA_SOURCE_TYPES)[number];

/** Literal label texts required by the rulings. */
export const LABELS = {
  chosenWithoutRanking: 'CHOSEN WITHOUT RANKING — NOT RECOMMENDED BY AQUA-GRID.',
  externalAction: 'Not recommended or approved by AQUA-GRID',
  notRanked: 'The system has not ranked or recommended these options.',
  synthetic: 'SYNTHETIC',
  syntheticMethod: 'SYNTHETIC DEMO SCORING METHOD — NOT SCIENTIFICALLY VALIDATED — NOT APPROVED FOR PRODUCTION',
} as const;

/** Decision lifecycle transitions (Architecture v0.3.3, 14 states). Branch-aware: not a single success pipeline. */
export const LIFECYCLE_TRANSITIONS: Record<string, readonly string[]> = {
  DRAFT: ['VALIDATED', 'HOLD'],
  VALIDATED: ['EVALUATED'],
  EVALUATED: ['RECOMMENDED', 'FEASIBLE_UNRANKED', 'HOLD'],
  RECOMMENDED: ['APPROVED', 'REVISED', 'REJECTED'],
  FEASIBLE_UNRANKED: ['CHOSEN_WITHOUT_RANKING', 'CLOSED_NO_SELECTION'],
  APPROVED: ['EXECUTED'],
  REVISED: ['EXECUTED'],
  CHOSEN_WITHOUT_RANKING: ['EXECUTED'],
  EXECUTED: ['OUTCOME_RECORDED'],
  OUTCOME_RECORDED: ['CLOSED'],
  HOLD: [],
  REJECTED: [],
  CLOSED_NO_SELECTION: [],
  CLOSED: [],
};
