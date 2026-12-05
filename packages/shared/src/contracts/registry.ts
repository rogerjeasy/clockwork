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
  catalogueHistory,
  catalogueOrganizations,
  changeCatalogue,
  getCatalogue,
} from './v1/catalogue';
import {
  getProfile,
  profileHistory,
  reviewProfile,
  saveProfile,
  searchPrincipals,
} from './v1/settings';
import { getRoles, getSetup, saveRoles } from './v2/settings';
import { grantRecordAccess } from './v1/record';
import { getRegime, listRegimes } from './v1/regimes';
import { exportEvidencePack, getEvidence, syncEvidenceRecord, verifyEvidence } from './v1/evidence';
import { getWall } from './v1/wall';
import { endDrill, exportDrillReport, listDrills, startDrill } from './v1/drills';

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
  [grantRecordAccess.key]: grantRecordAccess,
  [searchPrincipals.key]: searchPrincipals,
  [getProfile.key]: getProfile,
  [reviewProfile.key]: reviewProfile,
  [saveProfile.key]: saveProfile,
  [profileHistory.key]: profileHistory,
  [getCatalogue.key]: getCatalogue,
  [changeCatalogue.key]: changeCatalogue,
  [catalogueOrganizations.key]: catalogueOrganizations,
  [catalogueHistory.key]: catalogueHistory,
  [listRegimes.key]: listRegimes,
  [getRegime.key]: getRegime,
  [getEvidence.key]: getEvidence,
  [verifyEvidence.key]: verifyEvidence,
  [exportEvidencePack.key]: exportEvidencePack,
  [syncEvidenceRecord.key]: syncEvidenceRecord,
  [listDrills.key]: listDrills,
  [startDrill.key]: startDrill,
  [endDrill.key]: endDrill,
  [exportDrillReport.key]: exportDrillReport,
} as const;

export type Contracts = typeof contracts;
export type ContractKey = keyof Contracts;
/** The callables the full-page surfaces' resolver serves: the wall, the Entity Profile and the catalogue. */
export type PageContractKey =
  | 'v1.wall.get'
  | 'v1.profile.get'
  | 'v1.profile.review'
  | 'v1.profile.save'
  | 'v1.profile.history'
  | 'v1.catalogue.get'
  | 'v1.catalogue.change'
  | 'v1.catalogue.organizations'
  | 'v1.catalogue.history'
  | 'v1.regimes.list'
  | 'v1.regimes.get'
  // Drill Mode lives on the global page's Drills route (F10).
  | 'v1.drills.list'
  | 'v1.drills.start'
  | 'v1.drills.end'
  | 'v1.drills.exportReport';
/** The callables the admin page's resolver serves, for Jira admins (F1.1 P1). */
export type AdminContractKey =
  | 'v2.setup.get'
  | 'v2.roles.get'
  | 'v2.roles.save'
  | 'v1.roles.searchPrincipals'
  | 'v1.record.grantAccess';
/** The issue panel's resolver serves the rest. */
export type PanelContractKey = Exclude<ContractKey, PageContractKey | AdminContractKey>;
export type InputOf<K extends ContractKey> = z.input<Contracts[K]['input']>;
export type OutputOf<K extends ContractKey> = z.output<Contracts[K]['output']>;
