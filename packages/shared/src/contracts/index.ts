import type { z } from 'zod';
import { getIncidentSummary } from './v1/incident';

export { defineContract, type Contract } from './define';
export { getIncidentSummary, awarenessSourceSchema, type IncidentSummary } from './v1/incident';

/** Every callable, keyed by its versioned name. UI and backend both import this map. */
export const contracts = {
  [getIncidentSummary.key]: getIncidentSummary,
} as const;

export type Contracts = typeof contracts;
export type ContractKey = keyof Contracts;
export type InputOf<K extends ContractKey> = z.input<Contracts[K]['input']>;
export type OutputOf<K extends ContractKey> = z.output<Contracts[K]['output']>;
