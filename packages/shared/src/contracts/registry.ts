import type { z } from 'zod';
import { extendClock, getBoard, pauseClock, resumeClock } from './v1/clocks';
import { getClassification, recordFact } from './v1/classify';
import { recordDecision } from './v1/decisions';
import { getImpact, loadDemoImpact, setAffectedServices } from './v1/impact';
import { addManualObligation, recordSubmission } from './v1/obligations';

/** Every callable, keyed by its versioned name. UI and backend both import this map. */
export const contracts = {
  [getBoard.key]: getBoard,
  [recordDecision.key]: recordDecision,
  [pauseClock.key]: pauseClock,
  [resumeClock.key]: resumeClock,
  [extendClock.key]: extendClock,
  [addManualObligation.key]: addManualObligation,
  [recordSubmission.key]: recordSubmission,
  [getImpact.key]: getImpact,
  [getClassification.key]: getClassification,
  [recordFact.key]: recordFact,
  [setAffectedServices.key]: setAffectedServices,
  [loadDemoImpact.key]: loadDemoImpact,
} as const;

export type Contracts = typeof contracts;
export type ContractKey = keyof Contracts;
export type InputOf<K extends ContractKey> = z.input<Contracts[K]['input']>;
export type OutputOf<K extends ContractKey> = z.output<Contracts[K]['output']>;
