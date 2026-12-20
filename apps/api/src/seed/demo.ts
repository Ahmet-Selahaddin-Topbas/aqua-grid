/**
 * DEMO seed. Everything here is SYNTHETIC and exists only to exercise software pathways.
 * No value below is a biological threshold, a feeding percentage, a capacity, a coefficient or a regulatory limit.
 */
import type { ActivationChecklist, CriticalItemPolicy, RuleSetConfig, ThresholdRule } from '@aqua-grid/domain';
import type { Repo } from '../db/repo.ts';
import { DataService } from '../services/data.ts';
import { DecisionService } from '../services/decisions.ts';
import { GovernanceService } from '../services/governance.ts';

export const DEMO = {
  farmId: 'FARM-DEMO',
  cages: {
    A: 'CAGE-DEMO-A',
    B: 'CAGE-DEMO-B',
    C: 'CAGE-DEMO-C',
    D: 'CAGE-DEMO-D',
  },
  users: {
    operator: 'U-DEMO-OPERATOR',
    manager: 'U-DEMO-MANAGER',
    steward: 'U-DEMO-STEWARD',
    specialist: 'U-DEMO-SPECIALIST',
    approver: 'U-DEMO-APPROVER',
    reviewer: 'U-DEMO-REVIEWER',
  },
  sources: {
    sensor: 'SRC-DEMO-SENSOR',
    manual: 'SRC-DEMO-MANUAL',
    estimate: 'SRC-DEMO-ESTIMATE',
    detector: 'SRC-DEMO-DETECTOR',
  },
} as const;

const SYN = 'SYNTHETIC DEMO value — exercises software pathways only; not a scientific or site-specific value.';

const demoChecklist: ActivationChecklist = {
  question: { status: 'DEFINED', text: 'DEMO: which ration should this synthetic cage receive?', source: 'DEMO rule set (synthetic)' },
  alternatives: { status: 'DEFINED', text: 'DEMO: alternatives are entered by the operator', source: 'DEMO rule set (synthetic)' },
  criticalInputs: { status: 'DEFINED', text: 'DEMO: DO (constraint), BIOMASS (preference), WATER_TEMP (context)', source: 'DEMO rule set (synthetic)' },
  constraints: { status: 'DEFINED', text: 'DEMO: synthetic DO and ration cut-offs', source: 'DEMO rule set (synthetic)' },
  humanDecision: { status: 'DEFINED', text: 'Approve, revise or reject', source: 'PF4; TR-12' },
};

const thresholds: ThresholdRule[] = [
  {
    checkId: 'DEMO_DO_MIN',
    module: 'ENVIRONMENT',
    label: 'Dissolved oxygen (DEMO cut-off)',
    subject: { kind: 'OBSERVATION', variableCode: 'DO' },
    direction: 'LOW_IS_BAD',
    amberAt: 6,
    redAt: 4,
    unit: 'mg/L',
    source: SYN,
    synthetic: true,
  },
  {
    checkId: 'DEMO_RATION_LIMIT',
    module: 'ENVIRONMENT',
    label: 'Ration size (DEMO cut-off)',
    subject: { kind: 'OPTION_PARAMETER', parameter: 'ration_kg_per_day' },
    direction: 'HIGH_IS_BAD',
    amberAt: 900,
    redAt: 1100,
    unit: 'kg/day',
    source: SYN,
    synthetic: true,
  },
];

function demoConfig(extra: Partial<RuleSetConfig> = {}): RuleSetConfig {
  return {
    thresholds,
    approvedMethods: [{ module: 'PRODUCTION', methodId: 'DEMO_SYNTHETIC_OPTION_SCORE', ruleChangeId: null }],
    weights: null,
    capacityReferenceId: null,
    headroomRule: null,
    loadMethodId: null,
    profileOverrides: {
      FEEDING: {
        checklist: demoChecklist,
        moduleRoles: [
          { module: 'PRODUCTION', priority: 'PRIMARY', effect: 'PREFERENCE', source: 'Arch v0.3.3 §1.3' },
          { module: 'ENVIRONMENT', priority: 'SUPPORTING', effect: 'CONSTRAINT', source: 'Arch v0.3.3 §1.3' },
          { module: 'QUALITY', priority: 'NONE', effect: 'NOT_APPLICABLE', source: 'DEMO override (synthetic) — baseline is OPEN (O-20)' },
          { module: 'ECONOMY', priority: 'SUPPORTING', effect: 'PREFERENCE', source: 'Arch v0.3.3 §1.3' },
        ],
        capacityDependency: 'NOT_CRITICAL',
        applicableEnvironmentalChecks: ['DEMO_DO_MIN', 'DEMO_RATION_LIMIT'],
        declaredMaturity: 'ACTIVE',
      },
    },
    ...extra,
  };
}

const policies: CriticalItemPolicy[] = [
  { variableCode: 'DO', feeds: 'CONSTRAINT', acceptedStatuses: ['MEASURED'], methodReference: null, approvalReference: null, maxAgeHours: null },
  { variableCode: 'WATER_TEMP', feeds: 'CONTEXT', acceptedStatuses: ['MEASURED'], methodReference: null, approvalReference: null, maxAgeHours: null },
  { variableCode: 'BIOMASS', feeds: 'PREFERENCE', acceptedStatuses: ['MEASURED'], methodReference: null, approvalReference: null, maxAgeHours: null },
];

export function seedDemo(repo: Repo, opts: { withHistory?: boolean } = {}): { farmId: string } {
  const db = repo.db;
  if (repo.farm(DEMO.farmId)) throw new Error('DEMO farm already exists. Use "npm run db:reset" for a fresh database.');
  const now = repo.clock();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
  const U = DEMO.users;

  db.transaction(() => {
    db.run('INSERT INTO farm (id, name, location, is_synthetic, default_rule_set_line, created_at) VALUES (?,?,?,?,?,?)',
      DEMO.farmId, 'DEMO Synthetic Farm', 'Synthetic — no real location', 1, 'DEMO', repo.now());
    const cages: [string, string][] = [
      [DEMO.cages.A, 'Cage A — RECOMMEND scenario'],
      [DEMO.cages.B, 'Cage B — DO missing (HOLD)'],
      [DEMO.cages.C, 'Cage C — low DO (NO FEASIBLE OPTION)'],
      [DEMO.cages.D, 'Cage D — unranked scenario'],
    ];
    for (const [id, name] of cages) {
      db.run('INSERT INTO cage (id, farm_id, name, species, production_stage, is_synthetic) VALUES (?,?,?,?,?,?)', id, DEMO.farmId, name, 'Synthetic species', 'Grow-out (synthetic)', 1);
    }
    const users: [string, string][] = [
      [U.operator, 'Demo Operator'],
      [U.manager, 'Demo Manager'],
      [U.steward, 'Demo Data Steward'],
      [U.specialist, 'Demo Qualified Specialist'],
      [U.approver, 'Demo Independent Approver'],
      [U.reviewer, 'Demo Reviewer'],
    ];
    for (const [id, name] of users) db.run('INSERT INTO "user" (id, name, email, is_synthetic) VALUES (?,?,?,?)', id, name, null, 1);
    const sources: [string, string, string][] = [
      [DEMO.sources.sensor, 'DEMO synthetic sensor feed', 'DEMO'],
      [DEMO.sources.manual, 'DEMO manual entry', 'DEMO'],
      [DEMO.sources.estimate, 'DEMO synthetic estimate', 'DEMO'],
      [DEMO.sources.detector, 'DEMO synthetic detector output', 'DEMO'],
    ];
    for (const [id, name, type] of sources) db.run('INSERT INTO data_source (id, name, type, quality_status, is_synthetic) VALUES (?,?,?,?,?)', id, name, type, 'VALID', 1);
    repo.audit(null, 'farm', DEMO.farmId, 'DEMO_SEEDED', { note: 'All records SYNTHETIC.' });

    const ra = (userId: string, role: Parameters<Repo['insertRoleAssignment']>[0]['role'], extra: Partial<Parameters<Repo['insertRoleAssignment']>[0]> = {}) =>
      repo.insertRoleAssignment(
        { userId, role, farmId: DEMO.farmId, changeClasses: [], designatedBy: null, validFrom: hoursAgo(24 * 30), validTo: null, independenceStatement: null, qualificationReference: null, ...extra },
        null,
      );
    ra(U.operator, 'OPERATOR');
    ra(U.manager, 'MANAGER');
    ra(U.steward, 'DATA_STEWARD');
    ra(U.specialist, 'QUALIFIED_SPECIALIST', { qualificationReference: 'SYNTHETIC-QUALIFICATION-REF (demo account)' });
    ra(U.approver, 'INDEPENDENT_AUTHORISED_APPROVER', {
      changeClasses: ['FEASIBILITY', 'RECOMMENDATION'],
      designatedBy: U.manager,
      independenceStatement: 'SYNTHETIC demo statement: not the requester of any change they approve.',
    });
    ra(U.reviewer, 'REVIEWER');

    const demoV1 = repo.insertRuleSet(
      { farmId: DEMO.farmId, line: 'DEMO', version: 1, label: 'DEMO', config: demoConfig(), producedByChangeId: null, note: 'Initial DEMO rule set — SYNTHETIC cut-offs and synthetic Production method only.' },
      null,
    );
    for (const pol of policies) repo.insertCriticalItem('FEEDING', pol, demoV1.id);
    const testV1 = repo.insertRuleSet(
      { farmId: DEMO.farmId, line: 'TEST', version: 1, label: 'TEST', config: demoConfig(), producedByChangeId: null, note: 'Initial TEST rule set — for weighted-ranking tests (synthetic).' },
      null,
    );
    for (const pol of policies) repo.insertCriticalItem('FEEDING', pol, testV1.id);

    // Observations — all SYNTHETIC.
    const obs = (cageId: string | null, variableCode: string, value: number, unit: string, h: number, sourceId: string = DEMO.sources.sensor, dataStatus: 'MEASURED' | 'ESTIMATED' = 'MEASURED', qualityStatus: 'VALID' | 'SUSPECT' = 'VALID') =>
      repo.insertObservation({ farmId: DEMO.farmId, cageId, variableCode, value, unit, observedAt: hoursAgo(h), sourceId, dataStatus, qualityStatus, isSynthetic: true, derivation: null, supersedesId: null, note: 'SYNTHETIC' }, U.steward);
    obs(null, 'FEED_PRICE', 1.45, 'EUR/kg', 48, DEMO.sources.manual);
    for (const cage of [DEMO.cages.A, DEMO.cages.D]) {
      obs(cage, 'DO', 7.4, 'mg/L', 2);
      obs(cage, 'WATER_TEMP', 18.6, '°C', 2);
      obs(cage, 'BIOMASS', 42, 't', 20, DEMO.sources.estimate, 'ESTIMATED');
    }
    obs(DEMO.cages.B, 'WATER_TEMP', 18.9, '°C', 3);
    obs(DEMO.cages.B, 'BIOMASS', 39, 't', 20, DEMO.sources.manual);
    obs(DEMO.cages.C, 'DO', 3.6, 'mg/L', 1);
    obs(DEMO.cages.C, 'WATER_TEMP', 21.2, '°C', 1);
    obs(DEMO.cages.C, 'BIOMASS', 44, 't', 20, DEMO.sources.manual);
    // A suspect reading and its correction by supersession (history kept).
    const suspect = obs(DEMO.cages.B, 'SALINITY', 61, 'PSU', 6, DEMO.sources.sensor, 'MEASURED', 'SUSPECT');
    repo.insertObservation({ farmId: DEMO.farmId, cageId: DEMO.cages.B, variableCode: 'SALINITY', value: 37.8, unit: 'PSU', observedAt: hoursAgo(6), sourceId: DEMO.sources.manual, dataStatus: 'MEASURED', qualityStatus: 'VALID', isSynthetic: true, derivation: null, supersedesId: suspect.id, note: 'SYNTHETIC correction of a suspect reading' }, U.steward);
    // Production data for the monthly report (recent hours, so it lands in the current month).
    for (let d = 1; d <= 3; d++) {
      obs(DEMO.cages.A, 'FEED_SUPPLIED', 800 + d * 10, 'kg', d + 1, DEMO.sources.manual);
    }
    obs(DEMO.cages.A, 'BIOMASS_GAIN', 1900, 'kg', 1, DEMO.sources.manual);
    obs(DEMO.cages.A, 'MORTALITY_COUNT', 14, 'count', 3, DEMO.sources.manual);
  });

  const gov = new GovernanceService(repo);
  const data = new DataService(repo);
  const dec = new DecisionService(repo);

  // TR-16 on the DEMO and TEST lines: accepting ESTIMATED biomass as a PREFERENCE input needs Data Steward approval.
  // That requirement is separate from the DEMO/TEST waiver of PRODUCTION approvals (SV + independent GA).
  for (const line of ['DEMO', 'TEST']) {
    const acc = gov.request(
      {
        farmId: DEMO.farmId,
        targetRuleSetLine: line,
        payload: { kind: 'SET_INPUT_ACCEPTANCE', decisionType: 'FEEDING', variableCode: 'BIOMASS', feeds: 'PREFERENCE', acceptedStatuses: ['MEASURED', 'ESTIMATED'], methodReference: 'SYNTHETIC demo estimate method' },
        rationale: `${line}: let the synthetic biomass estimate feed the preference pathway, with an uncertainty acknowledgement.`,
        evidenceReferences: [],
      },
      U.manager,
    );
    gov.attest(acc.id, 'DATA_STEWARD_APPROVAL', { verdict: 'APPROVED', reference: 'DEMO-DSA-001 (synthetic estimate method reviewed for demo use)', evidenceReference: null, qualificationReference: null }, U.steward);
    gov.activate(acc.id, U.manager);
  }

  // TEST line: governed 50/50 weights (permitted only in TEST) and the raw feed-cost method, so two-module ranking can be exercised.
  const m = gov.request(
    { farmId: DEMO.farmId, targetRuleSetLine: 'TEST', payload: { kind: 'APPROVE_METHOD', module: 'ECONOMY', methodId: 'RAW_FEED_COST' }, rationale: 'TEST: exercise two-module ranking.', evidenceReferences: [] },
    U.steward,
  );
  gov.activate(m.id, U.manager);
  const w = gov.request(
    { farmId: DEMO.farmId, targetRuleSetLine: 'TEST', payload: { kind: 'SET_WEIGHTS', weights: { PRODUCTION: 0.5, ECONOMY: 0.5 } }, rationale: 'TEST-only 50/50 configuration. Not a scientific weighting method.', evidenceReferences: [] },
    U.steward,
  );
  gov.activate(w.id, U.manager);

  // Microplastic detection sample (assessment only; no threshold, no regulatory consequence).
  data.recordDetection(
    {
      farmId: DEMO.farmId,
      sample: { label: 'DEMO water sample 01', sampleType: 'water (synthetic)', quantity: null, quantityUnit: null, collectedAt: hoursAgo(30) },
      classes: [
        { className: 'fiber', count: 12, meanConfidence: 0.81 },
        { className: 'fragment', count: 5, meanConfidence: 0.74 },
      ],
      model: { name: 'DEMO synthetic detector', version: '0.0-demo', confidenceThreshold: null, calibrationStatus: 'NOT CALIBRATED — synthetic output' },
      sourceId: DEMO.sources.detector,
    },
    U.steward,
  );

  if (opts.withHistory !== false) {
    const opts3 = [
      { label: 'Ration 1 (large)', parameters: { ration_kg_per_day: 1150, demo_production_score: 90 } },
      { label: 'Ration 2 (medium)', parameters: { ration_kg_per_day: 950, demo_production_score: 80 } },
      { label: 'Ration 3 (small)', parameters: { ration_kg_per_day: 700, demo_production_score: 55 } },
    ];
    // A closed cycle: recommend → approve → execute → outcome → learning note.
    const d1 = dec.start({ farmId: DEMO.farmId, cageId: DEMO.cages.A, decisionType: 'FEEDING', options: opts3 }, U.operator);
    dec.approve(d1, { cautionAcknowledged: true, uncertaintyAcknowledged: true, reason: 'DEMO history' }, U.operator);
    dec.execution(d1, { executedParameters: { ration_kg_per_day: 950 }, deviationNote: null }, U.operator);
    dec.outcome(d1, { summary: 'DEMO: ration delivered as planned.', values: { feed_delivered_kg: 950 } }, U.operator);
    dec.learningNote(d1, { text: 'DEMO note: the AMBER caution was discussed at the morning check.', category: 'GENERAL', proposesRuleChange: false }, U.operator);
    // A HOLD with an external action recorded.
    const d2 = dec.start({ farmId: DEMO.farmId, cageId: DEMO.cages.B, decisionType: 'FEEDING', options: opts3 }, U.operator);
    dec.externalAction(d2, { action: 'Fed a reduced ration by hand', reason: 'DO probe offline; operator judgement', parameters: { ration_kg_per_day: 600 } }, U.operator);
    // Open decisions for the user to act on.
    dec.start({ farmId: DEMO.farmId, cageId: DEMO.cages.A, decisionType: 'FEEDING', options: opts3 }, U.operator);
    dec.start(
      {
        farmId: DEMO.farmId,
        cageId: DEMO.cages.D,
        decisionType: 'FEEDING',
        options: [
          { label: 'Ration X', parameters: { ration_kg_per_day: 820 } },
          { label: 'Ration Y', parameters: { ration_kg_per_day: 760 } },
        ],
      },
      U.operator,
    );
  }
  return { farmId: DEMO.farmId };
}
