/**
 * Observation intake (manual + CSV), corrections by supersession, validation view, detection records.
 * Raw data is never overwritten: a correction is a new observation that supersedes the old one.
 */
import { z } from 'zod';
import { ObservationCreateSchema, type DetectionCreateSchema, type Observation } from '@aqua-grid/domain';
import { GovernanceError, hasRole } from '@aqua-grid/governance';
import { currentObservations, latestByVariable, validateWithContext } from '@aqua-grid/validation';
import type { Repo } from '../db/repo.ts';
import { HttpError, notFound } from './errors.ts';

type Body<T extends z.ZodType> = z.infer<T>;

export const CSV_COLUMNS = ['cage_id', 'variable_code', 'value', 'unit', 'observed_at', 'source_id', 'data_status', 'quality_status'] as const;

export class DataService {
  constructor(private readonly repo: Repo) {}

  private guard(farmId: string, actorId: string) {
    const a = this.repo.roleAssignments(farmId);
    const now = this.repo.clock();
    if (!hasRole(a, actorId, farmId, 'OPERATOR', now) && !hasRole(a, actorId, farmId, 'DATA_STEWARD', now)) {
      throw new GovernanceError('CANNOT_RECORD_DATA', 'Only an Operator or Data Steward can record observations.');
    }
  }

  private check(body: Body<typeof ObservationCreateSchema>) {
    const farm = this.repo.farm(body.farmId);
    if (!farm) throw notFound('Farm');
    if (body.cageId && !this.repo.cages(farm.id).some((c) => c.id === body.cageId)) throw notFound('Cage');
    if (!this.repo.variables().some((v) => v.code === body.variableCode)) throw new HttpError(400, 'UNKNOWN_VARIABLE', `Unknown variable ${body.variableCode}.`);
    const source = this.repo.dataSources().find((s) => s.id === body.sourceId);
    if (!source) throw new HttpError(400, 'UNKNOWN_SOURCE', `Unknown data source ${body.sourceId}.`);
    if (source.isSynthetic && !farm.isSynthetic) throw new HttpError(400, 'SYNTHETIC_SOURCE_ON_REAL_FARM', 'A synthetic data source cannot feed a real farm.');
    if (body.dataStatus === 'DERIVED') {
      throw new HttpError(400, 'DERIVED_BY_CALCULATION_ONLY', 'DERIVED values are produced by registered calculations with their inputs recorded (TR-16), not entered by hand.');
    }
    if (body.supersedesId) {
      const old = this.repo.observation(body.supersedesId);
      if (!old || old.farmId !== farm.id) throw notFound('Superseded observation');
    }
    return farm;
  }

  record(body: Body<typeof ObservationCreateSchema>, actorId: string, note: string | null = null): Observation {
    const farm = this.check(body);
    this.guard(farm.id, actorId);
    return this.repo.insertObservation(
      {
        farmId: farm.id, cageId: body.cageId, variableCode: body.variableCode, value: body.value, unit: body.unit, observedAt: new Date(body.observedAt).toISOString(),
        sourceId: body.sourceId, dataStatus: body.dataStatus, qualityStatus: body.qualityStatus, isSynthetic: farm.isSynthetic, derivation: null,
        supersedesId: body.supersedesId, note,
      },
      actorId,
    );
  }

  /** CSV import: each row is validated independently; rows that fail parsing are rejected, never silently dropped. */
  importCsv(farmId: string, csv: string, actorId: string) {
    const farm = this.repo.farm(farmId);
    if (!farm) throw notFound('Farm');
    this.guard(farmId, actorId);
    const lines = csv.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length === 0) throw new HttpError(400, 'EMPTY_CSV', 'The CSV is empty.');
    const header = lines[0]!.split(',').map((h) => h.trim().toLowerCase());
    const missing = CSV_COLUMNS.filter((c) => c !== 'quality_status' && !header.includes(c));
    if (missing.length) throw new HttpError(400, 'CSV_COLUMNS', `Missing columns: ${missing.join(', ')}. Expected: ${CSV_COLUMNS.join(',')}`);
    const results: { row: number; ok: boolean; observationId?: string; errors?: string[] }[] = [];
    lines.slice(1).forEach((line, i) => {
      const cells = line.split(',').map((c) => c.trim());
      const get = (c: string) => cells[header.indexOf(c)] ?? '';
      const raw = get('value');
      const parsed = ObservationCreateSchema.safeParse({
        farmId,
        cageId: get('cage_id') || null,
        variableCode: get('variable_code'),
        value: raw === '' ? null : Number(raw),
        unit: get('unit'),
        observedAt: get('observed_at'),
        sourceId: get('source_id'),
        dataStatus: get('data_status'),
        qualityStatus: get('quality_status') || 'UNCHECKED',
      });
      if (!parsed.success) {
        results.push({ row: i + 2, ok: false, errors: parsed.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`) });
        return;
      }
      try {
        const o = this.record(parsed.data, actorId, 'CSV import');
        results.push({ row: i + 2, ok: true, observationId: o.id });
      } catch (e) {
        results.push({ row: i + 2, ok: false, errors: [e instanceof Error ? e.message : String(e)] });
      }
    });
    this.repo.audit(actorId, 'farm', farmId, 'CSV_IMPORT', { rows: results.length, accepted: results.filter((r) => r.ok).length });
    return { accepted: results.filter((r) => r.ok).length, rejected: results.filter((r) => !r.ok).length, results };
  }

  /** Data & Validation view: every current observation with the six-check validation result. */
  view(farmId: string, cageId: string | null) {
    const farm = this.repo.farm(farmId);
    if (!farm) throw notFound('Farm');
    const all = this.repo.observations(farmId, { cageId });
    const current = currentObservations(all);
    const ctx = { observations: all, variables: this.repo.variables(), sources: this.repo.dataSources(), now: this.repo.clock(), cageId };
    const latest = latestByVariable(all, cageId);
    return {
      farm: { id: farm.id, name: farm.name, isSynthetic: farm.isSynthetic },
      cageId,
      latestIds: [...latest.values()].map((o) => o.id),
      observations: current
        .filter((o) => !cageId || o.cageId === cageId || o.cageId === null)
        .sort((a, b) => b.observedAt.localeCompare(a.observedAt))
        .map((o) => ({ ...o, validation: validateWithContext(o, ctx) })),
      supersededCount: all.length - current.length,
    };
  }

  /** Provenance of one observation: source, derivation, the chain of corrections, and the six-check validation. */
  provenance(id: string) {
    const o = this.repo.observation(id);
    if (!o) throw notFound('Observation');
    const all = this.repo.observations(o.farmId);
    const chain: typeof all = [];
    let cur: (typeof all)[number] | undefined = o;
    while (cur?.supersedesId) {
      const prev = this.repo.observation(cur.supersedesId);
      if (!prev) break;
      chain.push(prev);
      cur = prev;
    }
    const supersededBy = all.find((x) => x.supersedesId === o.id) ?? null;
    const ctx = { observations: all, variables: this.repo.variables(), sources: this.repo.dataSources(), now: this.repo.clock(), cageId: o.cageId };
    return {
      observation: o,
      source: this.repo.dataSources().find((s) => s.id === o.sourceId) ?? null,
      variable: this.repo.variables().find((v) => v.code === o.variableCode) ?? null,
      derivation: o.derivation,
      supersedes: chain,
      supersededBy,
      validation: validateWithContext(o, ctx),
      audit: this.repo.auditEvents({ entity: 'observation', entityId: o.id, limit: 20 }),
    };
  }

  recordDetection(body: Body<typeof DetectionCreateSchema>, actorId: string) {
    const farm = this.repo.farm(body.farmId);
    if (!farm) throw notFound('Farm');
    this.guard(farm.id, actorId);
    const source = this.repo.dataSources().find((s) => s.id === body.sourceId);
    if (!source) throw new HttpError(400, 'UNKNOWN_SOURCE', `Unknown data source ${body.sourceId}.`);
    const sampleId = this.repo.id('SMP');
    const detId = this.repo.id('DET');
    this.repo.db.transaction(() => {
      this.repo.db.run(
        'INSERT INTO sample (id, farm_id, label, sample_type, quantity, quantity_unit, collected_at, is_synthetic) VALUES (?,?,?,?,?,?,?,?)',
        sampleId, farm.id, body.sample.label, body.sample.sampleType, body.sample.quantity, body.sample.quantityUnit, new Date(body.sample.collectedAt).toISOString(), farm.isSynthetic ? 1 : 0,
      );
      this.repo.db.run(
        'INSERT INTO detection_result (id, farm_id, sample_id, classes_json, model_json, source_id, recorded_by, recorded_at, is_synthetic) VALUES (?,?,?,?,?,?,?,?,?)',
        detId, farm.id, sampleId, JSON.stringify(body.classes), JSON.stringify(body.model), body.sourceId, actorId, this.repo.now(), farm.isSynthetic ? 1 : 0,
      );
      this.repo.audit(actorId, 'detection_result', detId, 'DETECTION_RECORDED', { sampleId, classes: body.classes.length });
    });
    return { id: detId, sampleId };
  }

  detections(farmId: string) {
    return this.repo.db
      .all<Record<string, string | number | null>>(
        'SELECT d.id, d.recorded_at, d.classes_json, d.model_json, d.is_synthetic, s.label, s.sample_type, s.quantity, s.quantity_unit, s.collected_at FROM detection_result d JOIN sample s ON s.id = d.sample_id WHERE d.farm_id = ? ORDER BY d.recorded_at DESC',
        farmId,
      )
      .map((r) => ({
        id: r.id, recordedAt: r.recorded_at, sample: { label: r.label, sampleType: r.sample_type, quantity: r.quantity, quantityUnit: r.quantity_unit, collectedAt: r.collected_at },
        classes: JSON.parse(r.classes_json as string), model: JSON.parse(r.model_json as string), isSynthetic: r.is_synthetic === 1,
      }));
  }
}
