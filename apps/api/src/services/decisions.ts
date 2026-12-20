/**
 * Decision cycle service: start → validate → modules → engine → card → human action (H1–H8)
 * → execution → outcome → learning. Every step is an INSERT; history is never rewritten.
 */
import { sha256Hex } from '../util/hash.ts';
import { z } from 'zod';
import {
  LABELS,
  LIFECYCLE_TRANSITIONS,
  resolveProfile,
  type ChooseSchema,
  type CriticalItemReport,
  type DecisionCreate,
  type DecisionStatus,
  type EngineResult,
  type ExecutionSchema,
  type ExternalActionSchema,
  type LearningNoteSchema,
  type ModuleCode,
  type ModuleResult,
  type OptionInput,
  type OutcomeSchema,
  type ReasonSchema,
  type ResolvedProfile,
  type ReviseSchema,
  type ApproveSchema,
  type RuleSet,
} from '@aqua-grid/domain';
import { assessOptionFeasibility, DecisionTypeNotRunnableError, evaluate, explain } from '@aqua-grid/decision-engine';
import { assertOperator, assertRuleSetAllowedForFarm, GovernanceError } from '@aqua-grid/governance';
import { assessOptions, capacityStatus, type AssessmentContext, type DetectionInput } from '@aqua-grid/modules';
import { evaluateCriticalItems, latestByVariable } from '@aqua-grid/validation';
import type { Repo } from '../db/repo.ts';
import { conflict, HttpError, notFound } from './errors.ts';
import { governanceHistoryForRuleSet } from './governance.ts';

type Body<T extends z.ZodType> = z.infer<T>;

interface Snapshot {
  evaluatedAt: string;
  profile: ResolvedProfile;
  criticalItems: CriticalItemReport;
  capacity: { verified: boolean; reason: string };
  inputs: {
    observationId: string;
    variableCode: string;
    value: number | null;
    unit: string;
    dataStatus: string;
    qualityStatus: string;
    observedAt: string;
    ageHours: number;
    sourceId: string;
    isSynthetic: boolean;
  }[];
  detection: DetectionInput | null;
}

interface OptionRow {
  id: string;
  decision_id: string;
  option_key: string;
  label: string;
  parameters_json: string;
  origin: string;
  created_at: string;
  is_synthetic: number;
}

export class DecisionService {
  constructor(private readonly repo: Repo) {}

  private get db() {
    return this.repo.db;
  }

  // ------------------------------------------------------------ context

  private ruleSetFor(farmId: string, line: string | undefined): { farm: NonNullable<ReturnType<Repo['farm']>>; ruleSet: RuleSet } {
    const farm = this.repo.farm(farmId);
    if (!farm) throw notFound('Farm');
    const ruleSet = this.repo.latestRuleSet(farmId, line ?? farm.defaultRuleSetLine);
    if (!ruleSet) throw notFound(`Rule set line ${line ?? farm.defaultRuleSetLine}`);
    assertRuleSetAllowedForFarm(ruleSet.label, farm.isSynthetic);
    return { farm, ruleSet };
  }

  private buildContext(farmId: string, cageId: string | null, ruleSet: RuleSet, profile: ResolvedProfile, detection: DetectionInput | null): AssessmentContext {
    const capacity = ruleSet.config.capacityReferenceId ? (this.repo.referenceValue(ruleSet.config.capacityReferenceId) ?? null) : null;
    return {
      profile,
      ruleSet,
      observations: this.repo.observations(farmId, { cageId }),
      variables: this.repo.variables(),
      sources: this.repo.dataSources(),
      now: this.repo.clock(),
      cageId,
      capacity,
      detection,
    };
  }

  private detection(id: string): DetectionInput {
    const r = this.db.get<Record<string, string>>(
      'SELECT d.*, s.label AS s_label, s.sample_type, s.quantity, s.quantity_unit FROM detection_result d JOIN sample s ON s.id = d.sample_id WHERE d.id = ?',
      id,
    );
    if (!r) throw notFound('Detection result');
    return {
      id: r.id!,
      sampleLabel: r.s_label!,
      sampleType: r.sample_type!,
      quantity: (r.quantity as unknown as number | null) ?? null,
      quantityUnit: r.quantity_unit ?? null,
      classes: JSON.parse(r.classes_json!),
      model: JSON.parse(r.model_json!),
    };
  }

  /** Resolve the profile, run the validation gate and the modules for a set of options (no persistence). */
  private analyse(farmId: string, cageId: string | null, ruleSet: RuleSet, decisionType: DecisionCreate['decisionType'], options: OptionInput[], detection: DetectionInput | null) {
    const profile = resolveProfile(this.repo.profileFor(decisionType, ruleSet));
    const ctx = this.buildContext(farmId, cageId, ruleSet, profile, detection);
    const criticalItems = evaluateCriticalItems(profile.criticalItems, {
      observations: ctx.observations,
      variables: ctx.variables,
      sources: ctx.sources,
      now: ctx.now,
      cageId,
    });
    const capacity = capacityStatus(ctx.capacity);
    const assessments = assessOptions(ctx, options);
    return { profile, ctx, criticalItems, capacity, assessments };
  }

  // ------------------------------------------------------------ start (validate + evaluate)

  start(input: DecisionCreate, actorId: string, rerunOf: string | null = null): string {
    const { farm, ruleSet } = this.ruleSetFor(input.farmId, input.ruleSetLine);
    assertOperator(this.repo.roleAssignments(farm.id), actorId, farm.id, this.repo.clock());
    if (input.cageId && !this.repo.cages(farm.id).some((c) => c.id === input.cageId)) throw notFound('Cage');

    const profile = resolveProfile(this.repo.profileFor(input.decisionType, ruleSet));
    if (profile.maturity === 'DESIGNED') {
      throw conflict('DECISION_TYPE_DESIGNED', `${input.decisionType} is DESIGNED and cannot run (R0).`, profile.maturityReasons);
    }

    let detection: DetectionInput | null = null;
    let optionInputs: { label: string; parameters: Record<string, number> }[] = input.options;
    if (profile.maturity === 'ASSESSMENT_ONLY') {
      if (input.decisionType === 'MICROPLASTIC_QUALITY') {
        if (!input.detectionId) throw new HttpError(400, 'DETECTION_REQUIRED', 'An assessment needs a recorded detection result (detectionId).');
        detection = this.detection(input.detectionId);
      }
      optionInputs = [{ label: 'Assessment', parameters: {} }];
    } else if (optionInputs.length === 0) {
      throw new HttpError(400, 'OPTIONS_REQUIRED', 'Enter at least one alternative. AQUA-GRID never invents alternatives (TR-11).');
    }

    const decisionId = this.repo.nextDecisionId(farm.isSynthetic);
    const options: OptionInput[] = optionInputs.map((o) => ({
      optionId: this.repo.id('OPT'),
      label: o.label,
      parameters: o.parameters,
      synthetic: farm.isSynthetic,
    }));

    const a = this.analyse(farm.id, input.cageId, ruleSet, input.decisionType, options, detection);
    let result: EngineResult;
    try {
      result = evaluate({
        profile: a.profile,
        ruleSet: { version: ruleSet.version, label: ruleSet.label, line: ruleSet.line, weights: ruleSet.config.weights },
        criticalItems: a.criticalItems,
        capacity: a.capacity,
        options: a.assessments,
      });
    } catch (e) {
      if (e instanceof DecisionTypeNotRunnableError) throw conflict('DECISION_TYPE_DESIGNED', e.message, e.reasons);
      throw e;
    }

    const now = this.repo.clock();
    const latest = latestByVariable(a.ctx.observations, input.cageId);
    const snapshot: Snapshot = {
      evaluatedAt: now.toISOString(),
      profile: a.profile,
      criticalItems: a.criticalItems,
      capacity: a.capacity,
      inputs: [...latest.values()].map((o) => ({
        observationId: o.id,
        variableCode: o.variableCode,
        value: o.value,
        unit: o.unit,
        dataStatus: o.dataStatus,
        qualityStatus: o.qualityStatus,
        observedAt: o.observedAt,
        ageHours: Math.round(((now.getTime() - Date.parse(o.observedAt)) / 3_600_000) * 10) / 10,
        sourceId: o.sourceId,
        isSynthetic: o.isSynthetic,
      })),
      detection,
    };

    this.db.transaction(() => {
      this.db.run(
        'INSERT INTO decision (id, farm_id, cage_id, lot_id, decision_type, rule_set_id, rule_set_line, rule_set_version, rule_set_label, maturity, created_by, created_at, context_snapshot_json, is_synthetic, detection_id, rerun_of) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        decisionId, farm.id, input.cageId, null, input.decisionType, ruleSet.id, ruleSet.line, ruleSet.version, ruleSet.label, a.profile.maturity,
        actorId, now.toISOString(), JSON.stringify(snapshot), farm.isSynthetic ? 1 : 0, input.detectionId ?? null, rerunOf,
      );
      this.repo.audit(actorId, 'decision', decisionId, 'DECISION_STARTED', { decisionType: input.decisionType, ruleSet: `${ruleSet.line} v${ruleSet.version}`, rerunOf });
      this.repo.pushState(decisionId, 'DRAFT', actorId);
      options.forEach((o, i) => {
        this.db.run(
          'INSERT INTO decision_option (id, decision_id, option_key, label, parameters_json, origin, created_at, is_synthetic) VALUES (?,?,?,?,?,?,?,?)',
          o.optionId, decisionId, String.fromCharCode(65 + i), o.label, JSON.stringify(o.parameters), 'OPERATOR', now.toISOString(), o.synthetic ? 1 : 0,
        );
      });
      const engineResultId = this.insertEngineResult(decisionId, 'EVALUATION', result);
      for (const asmt of a.assessments) {
        for (const [module, mr] of Object.entries(asmt.modules) as [ModuleCode, ModuleResult][]) {
          this.db.run(
            'INSERT INTO module_result (id, decision_id, option_id, module, engine_result_id, result_json, created_at) VALUES (?,?,?,?,?,?,?)',
            this.repo.id('MR'), decisionId, asmt.option.optionId, module, engineResultId, JSON.stringify(mr), now.toISOString(),
          );
        }
      }
      const text = explain(result);
      this.db.run(
        'INSERT INTO explanation (id, decision_id, engine_result_id, generator, text, trace_hash, created_at) VALUES (?,?,?,?,?,?,?)',
        this.repo.id('EXP'), decisionId, engineResultId, 'TEMPLATE', text, sha256Hex(JSON.stringify(result)), now.toISOString(),
      );
      if (result.outcome === 'HOLD' && result.rulesFired.some((r) => r.rule === 'R1')) {
        this.repo.pushState(decisionId, 'HOLD', null, 'Critical input missing or invalid (R1).');
        return;
      }
      this.repo.pushState(decisionId, 'VALIDATED', null);
      this.repo.pushState(decisionId, 'EVALUATED', null, `Engine outcome ${result.outcome}`);
      if (result.outcome === 'RECOMMEND') this.repo.pushState(decisionId, 'RECOMMENDED', null);
      if (result.outcome === 'FEASIBLE_UNRANKED') this.repo.pushState(decisionId, 'FEASIBLE_UNRANKED', null);
      if (result.outcome === 'HOLD') this.repo.pushState(decisionId, 'HOLD', null, result.holdReasons.join(' '));
    });
    return decisionId;
  }

  private insertEngineResult(decisionId: string, purpose: 'EVALUATION' | 'RECHECK', result: unknown, outcome?: string): string {
    const id = this.repo.id('ER');
    const seq = (this.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM engine_result WHERE decision_id = ?', decisionId)?.n ?? 0) + 1;
    this.db.run(
      'INSERT INTO engine_result (id, decision_id, seq, purpose, outcome, result_json, created_at) VALUES (?,?,?,?,?,?,?)',
      id, decisionId, seq, purpose, outcome ?? (result as EngineResult).outcome, JSON.stringify(result), this.repo.now(),
    );
    return id;
  }

  /**
   * A HOLD decision is never edited. Once the missing input exists, the operator re-runs it: a NEW decision with the
   * same alternatives, evaluated on current data, linked by rerun_of. The held record stays as it was.
   */
  rerun(id: string, actorId: string): string {
    const d = this.decisionRow(id);
    this.operatorGuard(d.farm_id as string, actorId);
    if (this.repo.decisionStatus(id) !== 'HOLD') throw conflict('RERUN_NOT_ALLOWED', 'Only a decision on HOLD can be re-run with current data.');
    const existing = this.db.get<{ id: string }>('SELECT id FROM decision WHERE rerun_of = ?', id);
    if (existing) throw conflict('ALREADY_RERUN', `This decision was already re-run as ${existing.id}.`, { decisionId: existing.id });
    const options = this.options(id)
      .filter((o) => o.origin === 'OPERATOR')
      .map((o) => ({ label: o.label, parameters: JSON.parse(o.parameters_json) as Record<string, number> }));
    return this.start(
      {
        farmId: d.farm_id as string,
        cageId: d.cage_id as string | null,
        decisionType: d.decision_type as DecisionCreate['decisionType'],
        ruleSetLine: d.rule_set_line as string,
        options,
        detectionId: (d.detection_id as string | null) ?? undefined,
      },
      actorId,
      id,
    );
  }

  /** Workspace pre-check: what the validation gate and capacity rules would say right now. Nothing is persisted. */
  precheck(farmId: string, decisionType: DecisionCreate['decisionType'], cageId: string | null, line: string | undefined) {
    const { ruleSet } = this.ruleSetFor(farmId, line);
    const profile = resolveProfile(this.repo.profileFor(decisionType, ruleSet));
    const base = {
      decisionType,
      ruleSet: { id: ruleSet.id, line: ruleSet.line, version: ruleSet.version, label: ruleSet.label },
      maturity: profile.maturity,
      maturityReasons: profile.maturityReasons,
      moduleRoles: profile.moduleRoles,
      capacityDependency: profile.capacityDependency,
    };
    if (profile.maturity === 'DESIGNED') return { ...base, runnable: false, holdExpected: false, criticalItems: null, policies: [], capacity: null, environmentalChecks: [], approvedMethods: [], weights: null };
    const a = this.analyse(farmId, cageId, ruleSet, decisionType, [], null);
    const env = a.profile.moduleRoles.find((r) => r.module === 'ENVIRONMENT');
    const checks = [...a.profile.applicableEnvironmentalChecks];
    if (env?.effect === 'CONSTRAINT' && a.profile.capacityDependency !== 'NOT_APPLICABLE' && !checks.includes('CARRYING_CAPACITY')) checks.push('CARRYING_CAPACITY');
    const holdExpected =
      a.criticalItems.failures.length > 0 ||
      (env?.effect === 'CONSTRAINT' && !a.capacity.verified && a.profile.capacityDependency !== 'NOT_CRITICAL' && a.profile.capacityDependency !== 'NOT_APPLICABLE');
    return {
      ...base,
      runnable: true,
      holdExpected,
      criticalItems: a.criticalItems,
      policies: a.profile.criticalItems,
      capacity: a.capacity,
      environmentalChecks: checks.map((id) => {
        const t = ruleSet.config.thresholds.find((x) => x.checkId === id);
        return { checkId: id, label: t?.label ?? id, configured: Boolean(t) || id === 'CARRYING_CAPACITY' || id === 'NP_PRESSURE', synthetic: t?.synthetic ?? false, source: t?.source ?? null };
      }),
      approvedMethods: ruleSet.config.approvedMethods,
      weights: ruleSet.config.weights,
    };
  }

  /** Branch-aware lifecycle: the path taken, the current state, and the next states still possible from it. */
  lifecycle(id: string) {
    const history = this.repo.stateHistory(id);
    const current = this.repo.decisionStatus(id);
    return {
      taken: history.map((h) => h.status),
      current,
      next: [...(LIFECYCLE_TRANSITIONS[current] ?? [])],
      terminal: (LIFECYCLE_TRANSITIONS[current] ?? []).length === 0,
    };
  }

  // ------------------------------------------------------------ reads

  private decisionRow(id: string) {
    const r = this.db.get<Record<string, string | number | null>>('SELECT * FROM decision WHERE id = ?', id);
    if (!r) throw notFound('Decision');
    return r;
  }

  private evaluation(id: string): { id: string; result: EngineResult } {
    const r = this.db.get<{ id: string; result_json: string }>("SELECT id, result_json FROM engine_result WHERE decision_id = ? AND purpose = 'EVALUATION' ORDER BY seq LIMIT 1", id);
    if (!r) throw notFound('Engine result');
    return { id: r.id, result: JSON.parse(r.result_json) };
  }

  private options(id: string): OptionRow[] {
    return this.db.all<OptionRow>('SELECT * FROM decision_option WHERE decision_id = ? ORDER BY created_at, option_key', id);
  }

  card(id: string) {
    const d = this.decisionRow(id);
    const snapshot = JSON.parse(d.context_snapshot_json as string) as Snapshot;
    const evaluation = this.evaluation(id);
    const result = evaluation.result;
    const status = this.repo.decisionStatus(id);
    const farm = this.repo.farm(d.farm_id as string)!;
    const cage = d.cage_id ? this.repo.cages(farm.id).find((c) => c.id === d.cage_id) : null;
    const moduleRows = this.db.all<{ option_id: string; module: string; result_json: string }>('SELECT option_id, module, result_json FROM module_result WHERE decision_id = ?', id);
    const options = this.options(id).map((o) => ({
      id: o.id,
      key: o.option_key,
      label: o.label,
      parameters: JSON.parse(o.parameters_json) as Record<string, number>,
      origin: o.origin,
      isSynthetic: o.is_synthetic === 1,
      verdict: result.options.find((v) => v.optionId === o.id) ?? null,
      modules: Object.fromEntries(moduleRows.filter((m) => m.option_id === o.id).map((m) => [m.module, JSON.parse(m.result_json)])),
    }));
    const humanActions = this.db.all<Record<string, string | number | null>>('SELECT * FROM human_action WHERE decision_id = ? ORDER BY at, rowid', id).map((h) => ({
      id: h.id, type: h.type, actorId: h.actor_id, at: h.at, optionId: h.option_id, reason: h.reason,
      revisedParameters: h.revised_parameters_json ? JSON.parse(h.revised_parameters_json as string) : null,
      recheck: h.recheck_json ? JSON.parse(h.recheck_json as string) : null,
      cautionAcknowledged: h.caution_acknowledged === 1, uncertaintyAcknowledged: h.uncertainty_acknowledged === 1, ruleSetVersion: h.rule_set_version,
      label: h.type === 'CHOOSE_WITHOUT_RANKING' ? LABELS.chosenWithoutRanking : null,
    }));
    const executions = this.db.all<Record<string, string | null>>('SELECT * FROM execution WHERE decision_id = ? ORDER BY at', id).map((e) => ({
      id: e.id, humanActionId: e.human_action_id, actorId: e.actor_id, at: e.at, executedParameters: JSON.parse(e.executed_parameters_json!), deviationNote: e.deviation_note,
    }));
    const outcomes = this.db.all<Record<string, string | null>>('SELECT * FROM outcome WHERE decision_id = ? ORDER BY at', id).map((o) => ({
      id: o.id, externalActionId: o.external_action_id, actorId: o.actor_id, at: o.at, summary: o.summary, values: JSON.parse(o.values_json!),
    }));
    const evaluations = this.db.all<Record<string, string | null>>('SELECT * FROM evaluation WHERE decision_id = ? ORDER BY at', id).map((e) => ({
      id: e.id, outcomeId: e.outcome_id, at: e.at, expected: e.expected_json ? JSON.parse(e.expected_json) : null, actual: JSON.parse(e.actual_json!), difference: e.difference_json ? JSON.parse(e.difference_json) : null, note: e.note,
    }));
    const learningNotes = this.db.all<Record<string, string | number | null>>('SELECT * FROM learning_note WHERE decision_id = ? ORDER BY at', id).map((l) => ({
      id: l.id, actorId: l.actor_id, at: l.at, text: l.text, category: l.category, proposesRuleChange: l.proposes_rule_change === 1,
    }));
    const externalActions = this.db.all<Record<string, string | null>>('SELECT * FROM external_action WHERE decision_id = ? ORDER BY at', id).map((x) => ({
      id: x.id, actorId: x.actor_id, at: x.at, action: x.action, reason: x.reason, parameters: x.parameters_json ? JSON.parse(x.parameters_json) : null,
      context: JSON.parse(x.context_json!), posthoc: x.posthoc_json ? JSON.parse(x.posthoc_json) : null, label: x.label,
    }));
    const explanation = this.db.get<{ text: string; generator: string; trace_hash: string }>('SELECT text, generator, trace_hash FROM explanation WHERE decision_id = ? ORDER BY created_at LIMIT 1', id);
    const ruleSet = this.repo.ruleSet(d.rule_set_id as string)!;
    const recommended = result.recommendedOptionId ? options.find((o) => o.id === result.recommendedOptionId) ?? null : null;

    return {
      decision: {
        id,
        decisionType: d.decision_type,
        title: snapshot.profile.title,
        maturity: d.maturity,
        farm: { id: farm.id, name: farm.name, isSynthetic: farm.isSynthetic },
        cage: cage ? { id: cage.id, name: cage.name, species: cage.species } : null,
        createdAt: d.created_at,
        createdBy: d.created_by,
        isSynthetic: d.is_synthetic === 1,
        labels: [
          ...(d.is_synthetic === 1 ? [LABELS.synthetic] : []),
          ...(ruleSet.label !== 'PRODUCTION' ? [`${ruleSet.label} RULE SET`] : []),
        ],
      },
      status,
      stateHistory: this.repo.stateHistory(id),
      lifecycle: this.lifecycle(id),
      rerun: {
        of: (d.rerun_of as string | null) ?? null,
        by: this.db.get<{ id: string }>('SELECT id FROM decision WHERE rerun_of = ?', id)?.id ?? null,
      },
      outcome: result.outcome,
      recommendation: result.outcome === 'RECOMMEND' && recommended ? { optionId: recommended.id, label: recommended.label } : null,
      noRecommendationNote:
        result.outcome === 'RECOMMEND'
          ? null
          : result.outcome === 'FEASIBLE_UNRANKED'
            ? LABELS.notRanked
            : result.outcome === 'HOLD'
              ? 'HOLD / INSUFFICIENT DATA — no recommendation.'
              : result.outcome === 'NO_FEASIBLE_OPTION'
                ? 'No feasible option — no recommendation.'
                : 'Assessment only — no recommendation.',
      engine: result,
      options,
      inputs: snapshot.inputs,
      criticalItems: snapshot.criticalItems,
      capacity: snapshot.capacity,
      profile: {
        moduleRoles: snapshot.profile.moduleRoles,
        capacityDependency: snapshot.profile.capacityDependency,
        checklist: snapshot.profile.checklist,
        profileSource: snapshot.profile.profileSource,
        maturityReasons: snapshot.profile.maturityReasons,
      },
      detection: snapshot.detection,
      expectedEffects: {
        available: false,
        note: 'Expected effects are not shown: no validated expected-effect method exists for this decision type.',
      },
      economicComparison: options
        .map((o) => ({ optionId: o.id, label: o.label, economy: o.modules.ECONOMY as Record<string, unknown> | undefined }))
        .filter((e) => e.economy && e.economy.kind === 'PREFERENCE_VALUE' && e.economy.status === 'OK')
        .map((e) => ({
          optionId: e.optionId,
          label: e.label,
          value: e.economy!.rawValue as number,
          unit: e.economy!.unit as string,
          methodId: e.economy!.methodId as string,
          usedForRanking: result.rankingSet.includes('ECONOMY'),
        })),
      acknowledgements: {
        cautionRequiredForOptionIds: result.options.filter((o) => o.feasible && o.cautions.length > 0).map((o) => o.optionId),
        uncertaintyRequired: snapshot.criticalItems.requiresUncertaintyAcknowledgement,
        acceptedNonMeasured: snapshot.criticalItems.acceptedNonMeasured,
      },
      ruleSet: { id: ruleSet.id, line: ruleSet.line, version: ruleSet.version, label: ruleSet.label, weights: ruleSet.config.weights },
      governanceHistory: governanceHistoryForRuleSet(this.repo, ruleSet),
      explanation: explanation ? { text: explanation.text, generator: explanation.generator, traceHash: explanation.trace_hash } : null,
      humanActions,
      executions,
      outcomes,
      evaluations,
      learningNotes,
      externalActions,
      allowedActions: this.allowedActions(status, result, Boolean(this.db.get('SELECT id FROM decision WHERE rerun_of = ?', id))),
    };
  }

  allowedActions(status: DecisionStatus, result: EngineResult, alreadyRerun = false): string[] {
    if (status === 'HOLD' && alreadyRerun) return ['RECORD_EXTERNAL_ACTION', 'LEARNING_NOTE'];
    switch (status) {
      case 'RECOMMENDED':
        return ['APPROVE', 'REVISE', 'REJECT'];
      case 'FEASIBLE_UNRANKED':
        return ['CHOOSE_WITHOUT_RANKING', 'CLOSE_NO_SELECTION'];
      case 'HOLD':
        return ['RERUN_WITH_CURRENT_DATA', 'RECORD_EXTERNAL_ACTION', 'LEARNING_NOTE'];
      case 'EVALUATED':
        return result.outcome === 'NO_FEASIBLE_OPTION' ? ['RECORD_EXTERNAL_ACTION', 'LEARNING_NOTE'] : ['LEARNING_NOTE'];
      case 'APPROVED':
      case 'REVISED':
      case 'CHOSEN_WITHOUT_RANKING':
        return ['RECORD_EXECUTION'];
      case 'EXECUTED':
        return ['RECORD_OUTCOME'];
      case 'OUTCOME_RECORDED':
        return ['LEARNING_NOTE'];
      default:
        return ['LEARNING_NOTE'];
    }
  }

  library(filter: { farmId?: string; cageId?: string; decisionType?: string; outcome?: string; status?: string; from?: string; to?: string; ruleSetVersion?: number }) {
    const where: string[] = [];
    const params: (string | number)[] = [];
    if (filter.farmId) { where.push('d.farm_id = ?'); params.push(filter.farmId); }
    if (filter.cageId) { where.push('d.cage_id = ?'); params.push(filter.cageId); }
    if (filter.decisionType) { where.push('d.decision_type = ?'); params.push(filter.decisionType); }
    if (filter.from) { where.push('d.created_at >= ?'); params.push(filter.from); }
    if (filter.to) { where.push('d.created_at <= ?'); params.push(filter.to); }
    if (filter.ruleSetVersion !== undefined) { where.push('d.rule_set_version = ?'); params.push(filter.ruleSetVersion); }
    const rows = this.db.all<Record<string, string | number | null>>(
      `SELECT d.*, (SELECT outcome FROM engine_result e WHERE e.decision_id = d.id AND e.purpose = 'EVALUATION' ORDER BY seq LIMIT 1) AS outcome,
              (SELECT COUNT(*) FROM external_action x WHERE x.decision_id = d.id) AS external_actions,
              (SELECT r.id FROM decision r WHERE r.rerun_of = d.id) AS rerun_by
         FROM decision d ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY d.created_at DESC, d.id DESC`,
      ...params,
    );
    return rows
      .map((r) => ({
        id: r.id as string,
        farmId: r.farm_id as string,
        cageId: r.cage_id as string | null,
        decisionType: r.decision_type as string,
        createdAt: r.created_at as string,
        createdBy: r.created_by as string,
        outcome: r.outcome as string,
        status: this.repo.decisionStatus(r.id as string),
        ruleSet: `${r.rule_set_line} v${r.rule_set_version}`,
        ruleSetLabel: r.rule_set_label as string,
        isSynthetic: r.is_synthetic === 1,
        externalActions: Number(r.external_actions),
        rerunOf: (r.rerun_of as string | null) ?? null,
        rerunBy: (r.rerun_by as string | null) ?? null,
      }))
      .filter((r) => (!filter.outcome || r.outcome === filter.outcome) && (!filter.status || r.status === filter.status));
  }

  // ------------------------------------------------------------ human actions (H1–H8)

  private operatorGuard(farmId: string, actorId: string) {
    assertOperator(this.repo.roleAssignments(farmId), actorId, farmId, this.repo.clock());
  }

  private requireStatus(id: string, allowed: DecisionStatus[], action: string): DecisionStatus {
    const s = this.repo.decisionStatus(id);
    if (!allowed.includes(s)) throw conflict('INVALID_STATE', `${action} is not allowed when the decision is ${s}.`);
    return s;
  }

  /** H2/H3/H5: revalidate one option against current data and all applicable constraints. */
  private recheck(d: Record<string, string | number | null>, option: OptionInput) {
    const snapshot = JSON.parse(d.context_snapshot_json as string) as Snapshot;
    const ruleSet = this.repo.ruleSet(d.rule_set_id as string)!;
    const a = this.analyse(d.farm_id as string, d.cage_id as string | null, ruleSet, d.decision_type as DecisionCreate['decisionType'], [option], snapshot.detection);
    const reasons: string[] = [];
    if (a.criticalItems.failures.length) reasons.push(...a.criticalItems.failures.map((f) => `${f.variableCode}: ${f.reasons.join(' ')}`));
    const env = a.profile.moduleRoles.find((r) => r.module === 'ENVIRONMENT');
    if (env?.effect === 'CONSTRAINT' && !a.capacity.verified && a.profile.capacityDependency !== 'NOT_CRITICAL' && a.profile.capacityDependency !== 'NOT_APPLICABLE') {
      reasons.push('Verified carrying capacity required for this decision (R6c).');
    }
    const f = assessOptionFeasibility(a.profile, a.assessments[0]!);
    if (f.notAssessable.length) reasons.push(`Not assessable: ${f.notAssessable.join(', ')} (R6e).`);
    if (f.blockingChecks.length) reasons.push(`RED: ${f.blockingChecks.map((c) => `${c.label} (${c.reason})`).join('; ')}`);
    return {
      feasible: reasons.length === 0 && f.feasible,
      reasons,
      cautions: f.cautions,
      summaries: f.summaries,
      requiresUncertaintyAcknowledgement: a.criticalItems.requiresUncertaintyAcknowledgement,
      modules: a.assessments[0]!.modules,
      checkedAt: this.repo.now(),
    };
  }

  private requireAcks(body: { cautionAcknowledged: boolean; uncertaintyAcknowledged: boolean }, needCaution: boolean, needUncertainty: boolean) {
    if (needCaution && !body.cautionAcknowledged) {
      throw conflict('CAUTION_ACK_REQUIRED', 'The chosen option is AMBER: acknowledge the caution before continuing (TR-14).');
    }
    if (needUncertainty && !body.uncertaintyAcknowledged) {
      throw conflict('UNCERTAINTY_ACK_REQUIRED', 'Accepted non-measured inputs influence this decision: acknowledge the uncertainty (TR-16).');
    }
  }

  private insertHumanAction(
    d: Record<string, string | number | null>,
    type: 'APPROVE' | 'REVISE' | 'REJECT' | 'CHOOSE_WITHOUT_RANKING' | 'CLOSE_NO_SELECTION',
    actorId: string,
    v: { optionId: string | null; reason: string | null; revisedParameters?: unknown; recheck?: unknown; caution: boolean; uncertainty: boolean; engineResultId: string | null },
  ): string {
    const id = this.repo.id('HA');
    this.db.run(
      'INSERT INTO human_action (id, decision_id, type, actor_id, at, option_id, reason, revised_parameters_json, recheck_json, caution_acknowledged, uncertainty_acknowledged, engine_result_id, rule_set_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
      id, d.id as string, type, actorId, this.repo.now(), v.optionId, v.reason, v.revisedParameters ? JSON.stringify(v.revisedParameters) : null,
      v.recheck ? JSON.stringify(v.recheck) : null, v.caution ? 1 : 0, v.uncertainty ? 1 : 0, v.engineResultId, Number(d.rule_set_version),
    );
    this.repo.audit(actorId, 'decision', d.id as string, `HUMAN_${type}`, { humanActionId: id, optionId: v.optionId, reason: v.reason });
    return id;
  }

  /** H1 — APPROVE the recommended option. */
  approve(id: string, body: Body<typeof ApproveSchema>, actorId: string) {
    const d = this.decisionRow(id);
    this.operatorGuard(d.farm_id as string, actorId);
    this.requireStatus(id, ['RECOMMENDED'], 'APPROVE');
    const ev = this.evaluation(id);
    const rec = ev.result.options.find((o) => o.optionId === ev.result.recommendedOptionId)!;
    const snapshot = JSON.parse(d.context_snapshot_json as string) as Snapshot;
    this.requireAcks(body, rec.cautions.length > 0, snapshot.criticalItems.requiresUncertaintyAcknowledgement);
    this.db.transaction(() => {
      this.insertHumanAction(d, 'APPROVE', actorId, {
        optionId: rec.optionId, reason: body.reason ?? null, caution: body.cautionAcknowledged, uncertainty: body.uncertaintyAcknowledged, engineResultId: ev.id,
      });
      this.repo.pushState(id, 'APPROVED', actorId);
    });
  }

  /** H2 (listed option) / H3 (new parameters) — revalidated; RED can never pass (H4). */
  revise(id: string, body: Body<typeof ReviseSchema>, actorId: string) {
    const d = this.decisionRow(id);
    this.operatorGuard(d.farm_id as string, actorId);
    this.requireStatus(id, ['RECOMMENDED'], 'REVISE');
    const ev = this.evaluation(id);
    let option: OptionInput;
    let newOption = false;
    if (body.optionId) {
      const row = this.options(id).find((o) => o.id === body.optionId);
      if (!row) throw notFound('Option');
      if (body.optionId === ev.result.recommendedOptionId) throw conflict('NOT_A_REVISION', 'This is the recommended option — use APPROVE.');
      const verdict = ev.result.options.find((o) => o.optionId === row.id);
      if (!verdict?.feasible) throw conflict('OPTION_NOT_FEASIBLE', 'A revision can only select a feasible option (H2, H4).');
      option = { optionId: row.id, label: row.label, parameters: JSON.parse(row.parameters_json), synthetic: row.is_synthetic === 1 };
    } else {
      option = { optionId: this.repo.id('OPT'), label: body.newOption!.label, parameters: body.newOption!.parameters, synthetic: d.is_synthetic === 1 };
      newOption = true;
    }
    const check = this.recheck(d, option);
    if (!check.feasible) throw conflict('REVISION_BLOCKED', 'Revision refused: it fails an applicable constraint or cannot be assessed (H3, H4).', check.reasons);
    this.requireAcks(body, check.cautions.length > 0, check.requiresUncertaintyAcknowledgement);
    this.db.transaction(() => {
      if (newOption) {
        this.db.run(
          'INSERT INTO decision_option (id, decision_id, option_key, label, parameters_json, origin, created_at, is_synthetic) VALUES (?,?,?,?,?,?,?,?)',
          option.optionId, id, `R${this.options(id).length + 1}`, option.label, JSON.stringify(option.parameters), 'REVISION', this.repo.now(), option.synthetic ? 1 : 0,
        );
      }
      const erId = this.insertEngineResult(id, 'RECHECK', check, check.feasible ? 'FEASIBLE' : 'BLOCKED');
      this.insertHumanAction(d, 'REVISE', actorId, {
        optionId: option.optionId, reason: body.reason, revisedParameters: newOption ? option.parameters : null, recheck: check,
        caution: body.cautionAcknowledged, uncertainty: body.uncertaintyAcknowledged, engineResultId: erId,
      });
      this.repo.pushState(id, 'REVISED', actorId);
    });
  }

  /** H7 — REJECT: only when a recommendation exists; reason required; no execution. */
  reject(id: string, body: Body<typeof ReasonSchema>, actorId: string) {
    const d = this.decisionRow(id);
    this.operatorGuard(d.farm_id as string, actorId);
    const status = this.repo.decisionStatus(id);
    if (status !== 'RECOMMENDED') throw conflict('REJECT_NOT_ALLOWED', `REJECT is only valid when a recommendation exists (TR-12); decision is ${status}.`);
    const ev = this.evaluation(id);
    this.db.transaction(() => {
      this.insertHumanAction(d, 'REJECT', actorId, {
        optionId: ev.result.recommendedOptionId, reason: body.reason, caution: false, uncertainty: false, engineResultId: ev.id,
      });
      this.repo.pushState(id, 'REJECTED', actorId, 'REJECTED / NOT EXECUTED');
    });
  }

  /** H5 — CHOOSE_WITHOUT_RANKING from FEASIBLE_UNRANKED, revalidated at selection time. */
  choose(id: string, body: Body<typeof ChooseSchema>, actorId: string) {
    const d = this.decisionRow(id);
    this.operatorGuard(d.farm_id as string, actorId);
    this.requireStatus(id, ['FEASIBLE_UNRANKED'], 'CHOOSE_WITHOUT_RANKING');
    const ev = this.evaluation(id);
    const row = this.options(id).find((o) => o.id === body.optionId);
    if (!row) throw notFound('Option');
    if (!ev.result.options.find((o) => o.optionId === row.id)?.feasible) throw conflict('OPTION_NOT_FEASIBLE', 'Only a feasible option can be chosen (TR-17).');
    const option: OptionInput = { optionId: row.id, label: row.label, parameters: JSON.parse(row.parameters_json), synthetic: row.is_synthetic === 1 };
    const check = this.recheck(d, option);
    if (!check.feasible) throw conflict('OPTION_NOT_FEASIBLE_NOW', 'The option is not feasible at the moment of selection (TR-17).', check.reasons);
    this.requireAcks(body, check.cautions.length > 0, check.requiresUncertaintyAcknowledgement);
    this.db.transaction(() => {
      const erId = this.insertEngineResult(id, 'RECHECK', check, 'FEASIBLE');
      this.insertHumanAction(d, 'CHOOSE_WITHOUT_RANKING', actorId, {
        optionId: row.id, reason: body.reason, recheck: check, caution: body.cautionAcknowledged, uncertainty: body.uncertaintyAcknowledged, engineResultId: erId,
      });
      this.repo.pushState(id, 'CHOSEN_WITHOUT_RANKING', actorId, LABELS.chosenWithoutRanking);
    });
  }

  /** H8 — CLOSE_NO_SELECTION from FEASIBLE_UNRANKED. */
  closeNoSelection(id: string, body: Body<typeof ReasonSchema>, actorId: string) {
    const d = this.decisionRow(id);
    this.operatorGuard(d.farm_id as string, actorId);
    this.requireStatus(id, ['FEASIBLE_UNRANKED'], 'CLOSE_NO_SELECTION');
    this.db.transaction(() => {
      this.insertHumanAction(d, 'CLOSE_NO_SELECTION', actorId, { optionId: null, reason: body.reason, caution: false, uncertainty: false, engineResultId: this.evaluation(id).id });
      this.repo.pushState(id, 'CLOSED_NO_SELECTION', actorId);
    });
  }

  /** H6 — external action after HOLD / NO_FEASIBLE_OPTION. The verdict never changes. */
  externalAction(id: string, body: Body<typeof ExternalActionSchema>, actorId: string): string {
    const d = this.decisionRow(id);
    this.operatorGuard(d.farm_id as string, actorId);
    const ev = this.evaluation(id);
    if (ev.result.outcome !== 'HOLD' && ev.result.outcome !== 'NO_FEASIBLE_OPTION') {
      throw conflict('EXTERNAL_ACTION_NOT_ALLOWED', 'External actions are recorded only after HOLD or NO_FEASIBLE_OPTION (TR-18).');
    }
    let posthoc: unknown = null;
    if (body.parameters) {
      const check = this.recheck(d, { optionId: 'EXTERNAL', label: body.action, parameters: body.parameters, synthetic: d.is_synthetic === 1 });
      posthoc = {
        status: 'INFORMATIONAL',
        note: 'Post-hoc assessment for information only. It is not an approval or validation of the action (TR-18).',
        feasibleUnderCurrentRules: check.feasible,
        reasons: check.reasons,
        cautions: check.cautions.map((c) => c.label),
        summaries: check.summaries,
      };
    }
    const snapshot = JSON.parse(d.context_snapshot_json as string) as Snapshot;
    const xid = this.repo.id('EXT');
    this.db.run(
      'INSERT INTO external_action (id, decision_id, actor_id, at, action, reason, parameters_json, context_json, posthoc_json, label) VALUES (?,?,?,?,?,?,?,?,?,?)',
      xid, id, actorId, this.repo.now(), body.action, body.reason, body.parameters ? JSON.stringify(body.parameters) : null,
      JSON.stringify({ engineOutcome: ev.result.outcome, holdReasons: ev.result.holdReasons, inputs: snapshot.inputs }), posthoc ? JSON.stringify(posthoc) : null, LABELS.externalAction,
    );
    this.repo.audit(actorId, 'decision', id, 'EXTERNAL_ACTION_RECORDED', { externalActionId: xid, verdictUnchanged: ev.result.outcome });
    return xid;
  }

  execution(id: string, body: Body<typeof ExecutionSchema>, actorId: string) {
    const d = this.decisionRow(id);
    this.operatorGuard(d.farm_id as string, actorId);
    this.requireStatus(id, ['APPROVED', 'REVISED', 'CHOSEN_WITHOUT_RANKING'], 'RECORD_EXECUTION');
    const ha = this.db.get<{ id: string }>("SELECT id FROM human_action WHERE decision_id = ? AND type IN ('APPROVE','REVISE','CHOOSE_WITHOUT_RANKING') ORDER BY at DESC, rowid DESC LIMIT 1", id)!;
    this.db.transaction(() => {
      const eid = this.repo.id('EXE');
      this.db.run(
        'INSERT INTO execution (id, decision_id, human_action_id, actor_id, at, executed_parameters_json, deviation_note) VALUES (?,?,?,?,?,?,?)',
        eid, id, ha.id, actorId, this.repo.now(), JSON.stringify(body.executedParameters), body.deviationNote,
      );
      this.repo.audit(actorId, 'decision', id, 'EXECUTION_RECORDED', { executionId: eid });
      this.repo.pushState(id, 'EXECUTED', actorId);
    });
  }

  outcome(id: string, body: Body<typeof OutcomeSchema>, actorId: string) {
    const d = this.decisionRow(id);
    this.operatorGuard(d.farm_id as string, actorId);
    if (body.externalActionId) {
      const x = this.db.get<{ id: string }>('SELECT id FROM external_action WHERE id = ? AND decision_id = ?', body.externalActionId, id);
      if (!x) throw notFound('External action');
    } else {
      this.requireStatus(id, ['EXECUTED'], 'RECORD_OUTCOME');
    }
    this.db.transaction(() => {
      const oid = this.repo.id('OUT');
      this.db.run(
        'INSERT INTO outcome (id, decision_id, external_action_id, actor_id, at, summary, values_json) VALUES (?,?,?,?,?,?,?)',
        oid, id, body.externalActionId ?? null, actorId, this.repo.now(), body.summary, JSON.stringify(body.values),
      );
      this.db.run(
        'INSERT INTO evaluation (id, decision_id, outcome_id, at, expected_json, actual_json, difference_json, note) VALUES (?,?,?,?,?,?,?,?)',
        this.repo.id('EVAL'), id, oid, this.repo.now(), null, JSON.stringify(body.values), null,
        'Expected effect not estimated: no validated expected-effect method exists, so no expected-vs-actual difference is computed.',
      );
      this.repo.audit(actorId, 'decision', id, 'OUTCOME_RECORDED', { outcomeId: oid, externalActionId: body.externalActionId ?? null });
      if (!body.externalActionId) this.repo.pushState(id, 'OUTCOME_RECORDED', actorId);
    });
  }

  learningNote(id: string, body: Body<typeof LearningNoteSchema>, actorId: string) {
    const d = this.decisionRow(id);
    const roles = this.repo.roleAssignments(d.farm_id as string).filter((r) => r.userId === actorId).map((r) => r.role);
    if (!roles.some((r) => r === 'OPERATOR' || r === 'MANAGER' || r === 'DATA_STEWARD')) {
      throw new GovernanceError('CANNOT_WRITE_NOTE', 'Only an Operator, Manager or Data Steward can write a learning note.');
    }
    const status = this.repo.decisionStatus(id);
    this.db.transaction(() => {
      const nid = this.repo.id('LRN');
      this.db.run(
        'INSERT INTO learning_note (id, decision_id, actor_id, at, text, category, proposes_rule_change) VALUES (?,?,?,?,?,?,?)',
        nid, id, actorId, this.repo.now(), body.text, body.category, body.proposesRuleChange ? 1 : 0,
      );
      this.repo.audit(actorId, 'decision', id, 'LEARNING_NOTE', { noteId: nid, proposesRuleChange: body.proposesRuleChange, note: 'A proposal never changes rules automatically.' });
      if (status === 'OUTCOME_RECORDED') this.repo.pushState(id, 'CLOSED', actorId);
    });
  }
}
