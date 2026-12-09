import { uiContracts } from './registry';
import {
  agentAwarenessCheck,
  agentProposeFacts,
  agentProposeText,
  agentClassificationStatus,
  agentDraftNotification,
  agentEvidencePack,
  agentImpactSummary,
  agentPostBrief,
  agentWhatChanged,
  explainAgentRegime,
  listAgentObligations,
} from './v1/agent';

// A module of its own, so a UI bundle, which imports only `uiContracts`, drops
// the Rovo and MCP schemas with it (the package declares no side effects).

/** The Rovo actions and MCP tools (F8, F9). */
const agentContracts = {
  [listAgentObligations.key]: listAgentObligations,
  [explainAgentRegime.key]: explainAgentRegime,
  [agentClassificationStatus.key]: agentClassificationStatus,
  [agentImpactSummary.key]: agentImpactSummary,
  [agentWhatChanged.key]: agentWhatChanged,
  [agentDraftNotification.key]: agentDraftNotification,
  [agentEvidencePack.key]: agentEvidencePack,
  [agentAwarenessCheck.key]: agentAwarenessCheck,
  [agentProposeText.key]: agentProposeText,
  [agentProposeFacts.key]: agentProposeFacts,
  [agentPostBrief.key]: agentPostBrief,
} as const;

/** Every callable, keyed by its versioned name. The backend and the contract tests import this map. */
export const contracts = { ...uiContracts, ...agentContracts } as const;
