/**
 * Method registry. A method only influences a decision when the active rule set lists it as approved.
 * Real (non-synthetic) Production, N/P and load methods: none exist yet (O-5, O-6). Their contracts are here;
 * only clearly labelled SYNTHETIC methods are registered, and they are refused under a PRODUCTION rule set.
 */
import type { ModuleCode, Observation, OptionInput } from '@aqua-grid/domain';

export interface MethodContext {
  latest: Map<string, Observation>;
}

export interface PreferenceMethod {
  id: string;
  module: ModuleCode;
  description: string;
  synthetic: boolean;
  unit: string;
  direction: 'HIGHER_IS_BETTER' | 'LOWER_IS_BETTER';
  compute(option: OptionInput, ctx: MethodContext): { value: number } | { unavailable: string };
}

export interface LoadMethod {
  id: string;
  description: string;
  synthetic: boolean;
  unit: string;
  compute(option: OptionInput, ctx: MethodContext): { value: number } | { unavailable: string };
}

/** Contract for a future, sourced and specialist-reviewed N/P pressure method (N-2, TR-4). */
export interface NpPressureMethod {
  id: string;
  version: string;
  citation: string;
  reviewReference: string;
  compute(option: OptionInput, ctx: MethodContext): { value: number; unit: string } | { unavailable: string };
}

export const PREFERENCE_METHODS: Record<string, PreferenceMethod> = {
  DEMO_SYNTHETIC_OPTION_SCORE: {
    id: 'DEMO_SYNTHETIC_OPTION_SCORE',
    module: 'PRODUCTION',
    description:
      'SYNTHETIC DEMO SCORING METHOD — NOT SCIENTIFICALLY VALIDATED — NOT APPROVED FOR PRODUCTION. Reads the operator-entered parameter demo_production_score only to exercise the ranking pathway.',
    synthetic: true,
    unit: 'synthetic score',
    direction: 'HIGHER_IS_BETTER',
    compute(option) {
      const v = option.parameters['demo_production_score'];
      return v === undefined ? { unavailable: 'Option has no demo_production_score parameter.' } : { value: v };
    },
  },
  RAW_FEED_COST: {
    id: 'RAW_FEED_COST',
    module: 'ECONOMY',
    description: 'Raw arithmetic: ration (kg/day) × feed price (EUR/kg) = EUR/day. Not an approved economic preference methodology by itself.',
    synthetic: false,
    unit: 'EUR/day',
    direction: 'LOWER_IS_BETTER',
    compute(option, ctx) {
      const ration = option.parameters['ration_kg_per_day'];
      const price = ctx.latest.get('FEED_PRICE');
      if (ration === undefined) return { unavailable: 'Option has no ration_kg_per_day parameter.' };
      if (!price || price.value === null) return { unavailable: 'No FEED_PRICE observation.' };
      if (price.unit !== 'EUR/kg') return { unavailable: `FEED_PRICE unit ${price.unit} unsupported.` };
      return { value: ration * price.value };
    },
  },
};

export const LOAD_METHODS: Record<string, LoadMethod> = {
  DEMO_SYNTHETIC_OPTION_LOAD: {
    id: 'DEMO_SYNTHETIC_OPTION_LOAD',
    description: 'SYNTHETIC demo load: reads the operator-entered parameter demo_np_load_kg. Not an N/P method (O-6).',
    synthetic: true,
    unit: 'kg',
    compute(option) {
      const v = option.parameters['demo_np_load_kg'];
      return v === undefined ? { unavailable: 'Option has no demo_np_load_kg parameter.' } : { value: v };
    },
  },
};

/** No sourced N/P pressure method exists yet (O-6). The registry is intentionally empty. */
export const NP_PRESSURE_METHODS: Record<string, NpPressureMethod> = {};
