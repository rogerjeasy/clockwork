import type { z } from 'zod';
import { extendClock, getBoard, pauseClock, resumeClock } from './v1/clocks';
import { dismissFactProposal, getClassification, getRecurring, recordFact } from './v1/classify';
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
  dismissProposal,
  withdrawApproval,
} from './v1/drafts';
import {
  catalogueHistory,
  catalogueOrganizations,
  changeCatalogue,
  getCatalogue,
} from './v1/catalogue';
import { searchPrincipals } from './v1/settings';
import { getProfile, profileHistory, reviewProfile, saveProfile } from './v2/profile';
import { getRoles, getSetup, saveRoles } from './v2/settings';
import { grantRecordAccess } from './v1/record';
import { listRegimes } from './v1/regimes';
import { createIncidentProject, getSeed, removeSeed, startSeed } from './v1/seed';
import { getRegime } from './v2/regimes';
import {
  exportEvidencePack,
  getEvidence,
  replayEvidence,
  syncEvidenceRecord,
  verifyEvidence,
} from './v1/evidence';
import { getWall } from './v1/wall';
import { endDrill, exportDrillReport, listDrills, startDrill } from './v1/drills';
import type { contracts } from './all';
import { getPortfolio } from './v1/portfolio';
import { getAwareness, recordAwareness } from './v1/awareness';

/**
 * The callables a Custom UI surface invokes. The UI client validates answers
 * against this map, so the Rovo and MCP schemas, which no surface calls, stay
 * out of the UI bundles.
 */
export const uiContracts = {
  [getBoard.key]: getBoard,
  [recordDecision.key]: recordDecision,
  [pauseClock.key]: pauseClock,
  [resumeClock.key]: resumeClock,
  [extendClock.key]: extendClock,
  [addManualObligation.key]: addManualObligation,
  [recordSubmission.key]: recordSubmission,
  [getImpact.key]: getImpact,
  [getClassification.key]: getClassification,
  [getRecurring.key]: getRecurring,
  [recordFact.key]: recordFact,
  [dismissFactProposal.key]: dismissFactProposal,
  [setAffectedServices.key]: setAffectedServices,
  [loadDemoImpact.key]: loadDemoImpact,
  [getWall.key]: getWall,
  [getDrafts.key]: getDrafts,
  [saveDraft.key]: saveDraft,
  [dismissProposal.key]: dismissProposal,
  [compareDrafts.key]: compareDrafts,
  [exportDraft.key]: exportDraft,
  [approveDraft.key]: approveDraft,
  [withdrawApproval.key]: withdrawApproval,
  [requestApproval.key]: requestApproval,
  [getSetup.key]: getSetup,
  [getRoles.key]: getRoles,
  [saveRoles.key]: saveRoles,
  [grantRecordAccess.key]: grantRecordAccess,
  [getSeed.key]: getSeed,
  [startSeed.key]: startSeed,
  [removeSeed.key]: removeSeed,
  [createIncidentProject.key]: createIncidentProject,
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
  [replayEvidence.key]: replayEvidence,
  [exportEvidencePack.key]: exportEvidencePack,
  [syncEvidenceRecord.key]: syncEvidenceRecord,
  [listDrills.key]: listDrills,
  [startDrill.key]: startDrill,
  [endDrill.key]: endDrill,
  [exportDrillReport.key]: exportDrillReport,
  [getPortfolio.key]: getPortfolio,
  [getAwareness.key]: getAwareness,
  [recordAwareness.key]: recordAwareness,
} as const;

export type Contracts = typeof contracts;
export type ContractKey = keyof Contracts;
/** The callables the full-page surfaces' resolver serves: the wall, the Entity Profile, the catalogue, the regimes and the portfolio. */
export type PageContractKey =
  | 'v1.wall.get'
  | 'v2.profile.get'
  | 'v2.profile.review'
  | 'v2.profile.save'
  | 'v2.profile.history'
  | 'v1.catalogue.get'
  | 'v1.catalogue.change'
  | 'v1.catalogue.organizations'
  | 'v1.catalogue.history'
  | 'v1.regimes.list'
  | 'v2.regimes.get'
  | 'v1.portfolio.get'
  // Drill Mode lives on the global page's Drills route (F10).
  | 'v1.drills.list'
  | 'v1.drills.start'
  | 'v1.drills.end'
  | 'v1.drills.exportReport';
/**
 * Setup and Roles, for Jira admins (F1.1 P1): served by the admin page's resolver
 * and, for the global page's Setup subpage, by the full pages' resolver too.
 */
export type AdminContractKey =
  | 'v2.setup.get'
  | 'v2.roles.get'
  | 'v2.roles.save'
  | 'v1.roles.searchPrincipals'
  | 'v1.record.grantAccess'
  | 'v1.seed.get'
  | 'v1.seed.start'
  | 'v1.seed.remove'
  | 'v1.setup.createIncidentProject';
/** The Rovo actions and MCP tools (F8, F9): each its own function, called with the action invocation shape. */
export type AgentContractKey = Extract<ContractKey, `v1.agent.${string}`>;
/** The callables a Custom UI surface may invoke. */
export type UiContractKey = keyof typeof uiContracts;
/** The issue panel's resolver serves the rest. */
export type PanelContractKey = Exclude<
  ContractKey,
  PageContractKey | AdminContractKey | AgentContractKey
>;
export type InputOf<K extends ContractKey> = z.input<Contracts[K]['input']>;
export type OutputOf<K extends ContractKey> = z.output<Contracts[K]['output']>;
