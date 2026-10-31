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
import {
  getProfile,
  getRoles,
  getSetup,
  profileHistory,
  reviewProfile,
  saveProfile,
  saveRoles,
  searchPrincipals,
} from './v1/settings';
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
  [getSetup.key]: getSetup,
  [getRoles.key]: getRoles,
  [saveRoles.key]: saveRoles,
  [searchPrincipals.key]: searchPrincipals,
  [getProfile.key]: getProfile,
  [reviewProfile.key]: reviewProfile,
  [saveProfile.key]: saveProfile,
  [profileHistory.key]: profileHistory,
} as const;

export type Contracts = typeof contracts;
export type ContractKey = keyof Contracts;
/** The callables the full-page surfaces' resolver serves: the wall and the Entity Profile. */
export type PageContractKey =
  'v1.wall.get' | 'v1.profile.get' | 'v1.profile.review' | 'v1.profile.save' | 'v1.profile.history';
/** The callables the admin page's resolver serves, for Jira admins (F1.1 P1). */
export type AdminContractKey =
  'v1.setup.get' | 'v1.roles.get' | 'v1.roles.save' | 'v1.roles.searchPrincipals';
/** The issue panel's resolver serves the rest. */
export type PanelContractKey = Exclude<ContractKey, PageContractKey | AdminContractKey>;
export type InputOf<K extends ContractKey> = z.input<Contracts[K]['input']>;
export type OutputOf<K extends ContractKey> = z.output<Contracts[K]['output']>;
