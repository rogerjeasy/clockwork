import type { z } from 'zod';
import { extendClock, getBoard, pauseClock, resumeClock } from './v1/clocks';
import { getClassification, recordFact } from './v1/classify';
import { recordDecision } from './v1/decisions';
import { getImpact, loadDemoImpact, setAffectedServices } from './v1/impact';
import { addManualObligation, recordSubmission } from './v1/obligations';
import {
  approveDraft,
  compareDrafts,
  exportDraft,
  getDrafts,
  requestApproval,
  saveDraft,
  withdrawApproval,
} from './v1/drafts';
import { getWall } from './v1/wall';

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
  [getWall.key]: getWall,
  [getDrafts.key]: getDrafts,
  [saveDraft.key]: saveDraft,
  [compareDrafts.key]: compareDrafts,
  [exportDraft.key]: exportDraft,
  [approveDraft.key]: approveDraft,
  [withdrawApproval.key]: withdrawApproval,
  [requestApproval.key]: requestApproval,
} as const;

export type Contracts = typeof contracts;
export type ContractKey = keyof Contracts;
/** The callables the full-page surfaces' resolver serves; the issue panel's serves the rest. */
export type PageContractKey = 'v1.wall.get';
export type PanelContractKey = Exclude<ContractKey, PageContractKey>;
export type InputOf<K extends ContractKey> = z.input<Contracts[K]['input']>;
export type OutputOf<K extends ContractKey> = z.output<Contracts[K]['output']>;
