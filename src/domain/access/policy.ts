import type { Role } from '@clockwork/shared';
import type { DecisionKind } from '@clockwork/shared/rules';

/** Every action a caller can be allowed to take. Each callable names exactly one. */
export type Capability =
  | 'incident.view'
  | 'decision.record'
  | 'clock.pauseExtend'
  | 'obligation.addManual'
  | 'submission.record'
  | 'profile.useDemo'
  | 'impact.edit'
  | 'facts.enter';

/** What the access check knows about a caller on one project. */
export interface AccessFacts {
  readonly roles: readonly Role[];
  readonly jiraAdmin: boolean;
  /** Jira's Edit issues permission on the incident's project. */
  readonly canEditIssues: boolean;
}

// DESIGN.md §4. Viewing needs no Clockwork role: Jira itself refuses issues the
// caller cannot browse, and the whole response team shares the same truth.
const DECIDERS: Record<DecisionKind, readonly Role[]> = {
  classification: ['compliance', 'legal'],
  materiality: ['compliance', 'legal'],
  data_risk: ['compliance', 'legal', 'dpo'],
};
const CLOCK_KEEPERS: readonly Role[] = ['compliance', 'legal'];
// Filing is the Compliance Owner's, and the DPO's for data-risk regimes; Legal
// approves notices but does not file them.
const SUBMITTERS: Record<DecisionKind, readonly Role[]> = {
  classification: ['compliance'],
  materiality: ['compliance'],
  data_risk: ['compliance', 'dpo'],
};
// A hand-added obligation belongs to no regime, so to the Compliance Owner.
const MANUAL_SUBMITTERS: readonly Role[] = ['compliance'];
// The Account Owner owns contractual customer notices (DESIGN.md §4, design D17).
const CONTRACT_KEEPERS: readonly Role[] = ['compliance', 'legal', 'account'];
const CONTRACT_SUBMITTERS: readonly Role[] = ['compliance', 'account'];
const ANY_SUBMITTER: readonly Role[] = [
  ...new Set([...Object.values(SUBMITTERS).flat(), ...MANUAL_SUBMITTERS, ...CONTRACT_SUBMITTERS]),
];

const holdsAny = (facts: AccessFacts, roles: readonly Role[]) =>
  facts.roles.some((role) => roles.includes(role));

/**
 * Whether the caller may take an action. For decisions, pass the kind to check
 * it exactly; without one, any role that may decide something qualifies, and
 * the service checks the kind once it knows the regime.
 */
export function allows(capability: Capability, facts: AccessFacts, kind?: DecisionKind): boolean {
  switch (capability) {
    case 'incident.view':
      return true;
    case 'decision.record':
      return holdsAny(facts, kind ? DECIDERS[kind] : DECIDERS.data_risk);
    case 'submission.record':
      // Without the obligation in hand, any role that may file something qualifies;
      // the service then checks the obligation with `allowsSubmission`.
      return holdsAny(facts, ANY_SUBMITTER);
    case 'clock.pauseExtend':
      return holdsAny(facts, CLOCK_KEEPERS);
    case 'obligation.addManual':
      // Without the obligation in hand, anyone who may add some obligation
      // qualifies; the service then checks it with `allowsManual`.
      return holdsAny(facts, CONTRACT_KEEPERS);
    case 'impact.edit':
    case 'facts.enter':
      // Recording facts is a responder's job, not a legal action (F3 D4, F2 D9).
      return facts.canEditIssues;
    case 'profile.useDemo':
      // Site-wide: every project's incidents would start clocks from it, so only
      // Jira admins, never roles granted by the project-admin bootstrap (D6).
      return facts.jiraAdmin;
  }
}

/**
 * Whether the caller may add an obligation by hand: Compliance and Legal, and
 * the Account Owner too when it tracks a contract clause.
 */
export function allowsManual(facts: AccessFacts, tracksContract: boolean): boolean {
  return holdsAny(facts, tracksContract ? CONTRACT_KEEPERS : CLOCK_KEEPERS);
}

/**
 * Whether the caller may record the submission of an obligation, by the kind
 * of decision its regime turns on; null for a hand-added obligation, which
 * belongs to no regime and so to the Compliance Owner, or to the Account
 * Owner as well when it tracks a contract clause.
 */
export function allowsSubmission(
  facts: AccessFacts,
  kind: DecisionKind | null,
  tracksContract = false,
): boolean {
  if (kind !== null) return holdsAny(facts, SUBMITTERS[kind]);
  return holdsAny(facts, tracksContract ? CONTRACT_SUBMITTERS : MANUAL_SUBMITTERS);
}
