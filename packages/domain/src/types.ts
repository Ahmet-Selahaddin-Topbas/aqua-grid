import type {
  AnalysisPriority,
  ApprovalDisplayStatus,
  ApprovalKind,
  AttestationVerdict,
  CapacityDependency,
  ChangeClass,
  ChangeType,
  ChecklistStatus,
  Completeness,
  ConstraintState,
  DataSourceType,
  DataStatus,
  DecisionEffect,
  DecisionTypeCode,
  EngineOutcome,
  InputFeeds,
  MaturityState,
  ModuleCode,
  ModuleResultStatus,
  QualityStatus,
  Role,
  RuleSetLabel,
  ValidationCheck,
} from './enums.ts';

// ---------------------------------------------------------------- registry

export interface ModuleRole {
  module: ModuleCode;
  priority: AnalysisPriority;
  effect: DecisionEffect;
  /** Where the role comes from (architecture citation or DEMO override). */
  source: string;
}

export interface ChecklistItem {
  status: ChecklistStatus;
  text: string;
  source: string;
}

/** Activation checklist (Architecture v0.3.3 §3.0, TR-11). */
export interface ActivationChecklist {
  question: ChecklistItem;
  alternatives: ChecklistItem;
  criticalInputs: ChecklistItem;
  constraints: ChecklistItem;
  humanDecision: ChecklistItem;
}

/** Acceptance policy for one critical input of one decision type (TR-16). */
export interface CriticalItemPolicy {
  variableCode: string;
  feeds: InputFeeds;
  /** Data statuses that may satisfy the item. MEASURED is always acceptable. */
  acceptedStatuses: DataStatus[];
  methodReference: string | null;
  /** Reference to the approving rule_change (required for any non-measured acceptance). */
  approvalReference: string | null;
  /** Maximum data age; null = not yet defined (O-14), so no staleness check is applied. */
  maxAgeHours: number | null;
}

export interface DecisionTypeProfile {
  code: DecisionTypeCode;
  title: string;
  checklist: ActivationChecklist;
  moduleRoles: ModuleRole[];
  capacityDependency: CapacityDependency;
  criticalItems: CriticalItemPolicy[];
  /** Environmental check ids that apply to this decision type (N-8). */
  applicableEnvironmentalChecks: string[];
  /** Declared maturity before activation-rule enforcement. */
  declaredMaturity: MaturityState;
  /** BASELINE = architecture registry; DEMO/TEST = synthetic override from a rule set. */
  profileSource: 'BASELINE' | 'DEMO' | 'TEST';
}

export interface ResolvedProfile extends DecisionTypeProfile {
  maturity: MaturityState;
  maturityReasons: string[];
}

// ---------------------------------------------------------------- data

export interface VariableDef {
  code: string;
  name: string;
  canonicalUnit: string;
  allowedUnits: string[];
  /** Physical bounds implied by the unit only (V-5); null = none. */
  physicalMin: number | null;
  physicalMax: number | null;
  description: string;
  openNote: string | null;
}

export interface DataSource {
  id: string;
  name: string;
  type: DataSourceType;
  qualityStatus: QualityStatus;
  isSynthetic: boolean;
}

export interface Derivation {
  methodReference: string;
  sourceObservationIds: string[];
  calculatedAt: string;
  note: string | null;
}

export interface Observation {
  id: string;
  farmId: string;
  cageId: string | null;
  variableCode: string;
  value: number | null;
  unit: string;
  observedAt: string;
  recordedAt: string;
  sourceId: string;
  dataStatus: DataStatus;
  qualityStatus: QualityStatus;
  isSynthetic: boolean;
  derivation: Derivation | null;
  supersedesId: string | null;
}

export interface ValidationIssue {
  check: ValidationCheck;
  message: string;
}

export interface ObservationValidation {
  observationId: string;
  variableCode: string;
  valid: boolean;
  issues: ValidationIssue[];
}

export interface CriticalItemFailure {
  variableCode: string;
  reasons: string[];
}

export interface AcceptedNonMeasuredInput {
  variableCode: string;
  observationId: string;
  dataStatus: DataStatus;
  /** Non-measured statuses found in the source chain of a DERIVED value. */
  chainUncertainty: DataStatus[];
  feeds: InputFeeds;
  approvalReference: string | null;
}

export interface CriticalItemReport {
  failures: CriticalItemFailure[];
  acceptedNonMeasured: AcceptedNonMeasuredInput[];
  usedObservationIds: string[];
  requiresUncertaintyAcknowledgement: boolean;
}

// ---------------------------------------------------------------- rule sets & reference values

export type ThresholdSubject =
  | { kind: 'OBSERVATION'; variableCode: string }
  | { kind: 'OPTION_PARAMETER'; parameter: string };

/** A sourced cut-off that turns a check into GREEN / AMBER / RED. */
export interface ThresholdRule {
  checkId: string;
  module: 'ENVIRONMENT' | 'QUALITY';
  label: string;
  subject: ThresholdSubject;
  /** HIGH_IS_BAD: value >= redAt → RED, >= amberAt → AMBER. LOW_IS_BAD: value <= redAt → RED, <= amberAt → AMBER. */
  direction: 'HIGH_IS_BAD' | 'LOW_IS_BAD';
  amberAt: number;
  redAt: number;
  unit: string;
  source: string;
  synthetic: boolean;
}

export interface HeadroomRule {
  amberBelowRatio: number;
  redBelowRatio: number;
  source: string;
  synthetic: boolean;
}

export interface ApprovedMethod {
  module: ModuleCode;
  methodId: string;
  ruleChangeId: string | null;
}

export interface ProfileOverride {
  moduleRoles?: ModuleRole[];
  checklist?: ActivationChecklist;
  capacityDependency?: CapacityDependency;
  applicableEnvironmentalChecks?: string[];
  declaredMaturity?: MaturityState;
}

export interface RuleSetConfig {
  thresholds: ThresholdRule[];
  approvedMethods: ApprovedMethod[];
  /** Preference weights keyed by module; only used when two modules are in the ranking set. */
  weights: Partial<Record<ModuleCode, number>> | null;
  capacityReferenceId: string | null;
  headroomRule: HeadroomRule | null;
  /** Approved method for computing nutrient load per option (none = Headroom unavailable). */
  loadMethodId: string | null;
  profileOverrides: Partial<Record<DecisionTypeCode, ProfileOverride>>;
}

export interface RuleSet {
  id: string;
  farmId: string;
  line: string;
  version: number;
  label: RuleSetLabel;
  config: RuleSetConfig;
  producedByChangeId: string | null;
  createdAt: string;
  note: string;
}

export interface ReferenceValue {
  id: string;
  farmId: string;
  kind: string;
  value: number;
  unit: string;
  dataStatus: DataStatus;
  verified: boolean;
  citation: string | null;
  evidenceCode: string | null;
  status: 'OPEN' | 'DRAFT' | 'ACTIVE' | 'RETIRED';
  isSynthetic: boolean;
}

// ---------------------------------------------------------------- engine I/O

export interface OptionInput {
  optionId: string;
  label: string;
  parameters: Record<string, number>;
  synthetic: boolean;
}

export interface CheckResult {
  checkId: string;
  label: string;
  module: ModuleCode;
  status: 'EVALUATED' | 'UNAVAILABLE';
  state: ConstraintState | null;
  value: number | null;
  unit: string | null;
  reason: string;
  source: string | null;
  synthetic: boolean;
}

export interface ConstraintModuleResult {
  kind: 'CONSTRAINT_CHECKS';
  module: ModuleCode;
  status: ModuleResultStatus;
  checks: CheckResult[];
  notes: string[];
}

export interface PreferenceModuleResult {
  kind: 'PREFERENCE_VALUE';
  module: ModuleCode;
  status: ModuleResultStatus;
  methodId: string | null;
  methodApproved: boolean;
  rawValue: number | null;
  unit: string | null;
  direction: 'HIGHER_IS_BETTER' | 'LOWER_IS_BETTER' | null;
  reason: string;
  synthetic: boolean;
}

export interface InformationalModuleResult {
  kind: 'INFORMATIONAL';
  module: ModuleCode;
  status: 'INFORMATIONAL' | 'UNAVAILABLE' | 'NOT_APPLICABLE';
  summary: string;
  details: Record<string, unknown>;
}

export type ModuleResult = ConstraintModuleResult | PreferenceModuleResult | InformationalModuleResult;

export interface OptionAssessment {
  option: OptionInput;
  modules: Partial<Record<ModuleCode, ModuleResult>>;
}

export interface EngineInput {
  profile: ResolvedProfile;
  ruleSet: { version: number; label: RuleSetLabel; line: string; weights: Partial<Record<ModuleCode, number>> | null };
  criticalItems: CriticalItemReport;
  capacity: { verified: boolean; reason: string };
  options: OptionAssessment[];
}

export interface EnvironmentSummary {
  state: ConstraintState | null;
  completeness: Completeness;
  unavailableChecks: string[];
  display: string;
}

export interface OptionVerdict {
  optionId: string;
  label: string;
  feasible: boolean;
  blockingChecks: CheckResult[];
  cautions: CheckResult[];
  constraintSummaries: Partial<Record<ModuleCode, EnvironmentSummary>>;
  scores: Partial<Record<ModuleCode, number>>;
  combinedScore: number | null;
  rank: number | null;
}

export interface RuleFired {
  rule: string;
  detail: string;
}

export interface EngineResult {
  outcome: EngineOutcome;
  decisionType: DecisionTypeCode;
  maturity: MaturityState;
  ruleSetVersion: number;
  ruleSetLabel: RuleSetLabel;
  ruleSetLine: string;
  holdReasons: string[];
  options: OptionVerdict[];
  rankingSet: ModuleCode[];
  weightsUsed: Partial<Record<ModuleCode, number>> | null;
  rankingNote: string;
  recommendedOptionId: string | null;
  rulesFired: RuleFired[];
}

// ---------------------------------------------------------------- governance

export interface RoleAssignment {
  id: string;
  userId: string;
  role: Role;
  farmId: string;
  /** Change classes covered (relevant for INDEPENDENT_AUTHORISED_APPROVER). */
  changeClasses: ChangeClass[];
  designatedBy: string | null;
  validFrom: string;
  validTo: string | null;
  independenceStatement: string | null;
  qualificationReference: string | null;
}

export interface RuleChange {
  id: string;
  farmId: string;
  targetRuleSetLine: string;
  targetLabel: RuleSetLabel;
  changeType: ChangeType;
  changeClass: ChangeClass;
  payload: RuleChangePayload;
  rationale: string;
  evidenceReferences: string[];
  requestedBy: string;
  requestedAt: string;
}

export type RuleChangePayload =
  | { kind: 'ADD_THRESHOLD'; threshold: ThresholdRule }
  | { kind: 'SET_WEIGHTS'; weights: Partial<Record<ModuleCode, number>> }
  | { kind: 'APPROVE_METHOD'; module: ModuleCode; methodId: string }
  | {
      kind: 'SET_INPUT_ACCEPTANCE';
      decisionType: DecisionTypeCode;
      variableCode: string;
      feeds: InputFeeds;
      acceptedStatuses: DataStatus[];
      methodReference: string;
    }
  | { kind: 'SET_CAPACITY'; value: number; unit: string; dataStatus: 'MEASURED' | 'DERIVED'; citation: string; evidenceCode: string | null }
  | { kind: 'SET_HEADROOM_RULE'; rule: HeadroomRule };

export interface Attestation {
  id: string;
  ruleChangeId: string;
  kind: ApprovalKind;
  actorId: string;
  at: string;
  verdict: AttestationVerdict;
  reference: string;
  evidenceReference: string | null;
  qualificationReference: string | null;
}

export interface ApprovalDisplay {
  kind: ApprovalKind;
  status: ApprovalDisplayStatus;
  by: string | null;
  at: string | null;
  reference: string | null;
}
