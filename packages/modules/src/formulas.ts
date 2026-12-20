/**
 * Formulas that the reference documents state explicitly. Nothing here is a coefficient or threshold.
 *  - FCR = feed supplied / biomass gain           (Blueprint v2.0 §3, P-2)
 *  - Headroom = Capacity − Load                    (Blueprint v2.0 §3, N-4)
 *  - Headroom Ratio = (Capacity − Load) / Capacity (Blueprint v2.0 §3, N-4)
 *  - Whole = Q × Pw; Processed = (Q × Y × Pp) − Cp − Cl − Cv; ΔV = Processed − Whole (Blueprint v2.0 §3, E-1)
 */
import { toCanonical, type Derivation, type Observation } from '@aqua-grid/domain';

export class FormulaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FormulaError';
  }
}

export interface FcrResult {
  value: number;
  unit: 'ratio';
  dataStatus: 'DERIVED';
  derivation: Derivation;
}

/**
 * FCR per cage and period. The biomass-gain definition (with or without dead-fish biomass) is OPEN (O-14):
 * the supplied gain value is used as given and the record says so — no interpretation is chosen silently.
 */
export function computeFcr(feed: Observation, gain: Observation, calculatedAt: string): FcrResult {
  if (feed.variableCode !== 'FEED_SUPPLIED') throw new FormulaError('First input must be FEED_SUPPLIED.');
  if (gain.variableCode !== 'BIOMASS_GAIN') throw new FormulaError('Second input must be BIOMASS_GAIN.');
  if (feed.value === null || gain.value === null) throw new FormulaError('FCR needs both feed supplied and biomass gain values.');
  const feedKg = toCanonical(feed.value, feed.unit, 'kg');
  const gainKg = toCanonical(gain.value, gain.unit, 'kg');
  if (feedKg === null || gainKg === null) throw new FormulaError('Unsupported mass unit for FCR.');
  if (gainKg <= 0) throw new FormulaError('FCR is undefined when biomass gain is zero or negative.');
  return {
    value: feedKg / gainKg,
    unit: 'ratio',
    dataStatus: 'DERIVED',
    derivation: {
      methodReference: 'FCR = feed supplied / biomass gain (Blueprint v2.0 §3, P-2)',
      sourceObservationIds: [feed.id, gain.id],
      calculatedAt,
      note: 'Biomass gain used as supplied; its definition (with/without dead-fish biomass) is OPEN (O-14).',
    },
  };
}

export function headroom(capacity: number, load: number): number {
  return capacity - load;
}

export function headroomRatio(capacity: number, load: number): number {
  if (!(capacity > 0)) throw new FormulaError('Headroom Ratio requires a positive verified capacity.');
  return (capacity - load) / capacity;
}

export interface ValueInputs {
  /** Q — lot quantity, kg whole fish */
  quantityKg: number;
  /** Pw — whole-fish price, currency per kg */
  wholePricePerKg: number;
  /** Y — processing yield, fraction of whole weight (0 < Y ≤ 1) */
  yieldFraction: number;
  /** Pp — processed-product price, currency per kg of product */
  processedPricePerKg: number;
  /** Cp — processing cost for the lot, currency */
  processingCost: number;
  /** Cl — logistics cost for the lot, currency */
  logisticsCost: number;
  /** Cv — "other variable costs" for the lot, currency. Meaning and unit basis OPEN (O-27). */
  otherCost: number;
}

export interface ValueResult {
  wholeValue: number;
  processedValue: number;
  deltaV: number;
  unitNote: string;
}

export function valueComparison(i: ValueInputs): ValueResult {
  if (!(i.yieldFraction > 0 && i.yieldFraction <= 1)) throw new FormulaError('Yield must be a fraction in (0, 1].');
  if (i.quantityKg < 0) throw new FormulaError('Quantity cannot be negative.');
  const wholeValue = i.quantityKg * i.wholePricePerKg;
  const processedValue = i.quantityKg * i.yieldFraction * i.processedPricePerKg - i.processingCost - i.logisticsCost - i.otherCost;
  return {
    wholeValue,
    processedValue,
    deltaV: processedValue - wholeValue,
    unitNote: 'All values in the price currency for the whole lot. Cv meaning and unit basis are OPEN (O-27).',
  };
}
