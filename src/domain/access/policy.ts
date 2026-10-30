import type { Role } from '@clockwork/shared';
import type { DecisionKind } from '@clockwork/shared/rules';

/** Every action a caller can be allowed to take. Each callable names exactly one. */
export type Capability =
  | 'incident.view'
  | 'decision.record'
  | 'clock.pauseExtend'
  | 'obligation.addManual'
  | 'submission.record'
  | 'profile.useDemo';

/** What the access check knows about a caller on one project. */
export interface AccessFacts {
  readonly roles: readonly Role[];
  readonly jiraAdmin: boolean;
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
const ANY_SUBMITTER: readonly Role[] = [
  ...new Set([...Object.values(SUBMITTERS).flat(), ...MANUAL_SUBMITTERS]),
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
    case 'obligation.addManual':
      return holdsAny(facts, CLOCK_KEEPERS);
    case 'profile.useDemo':
      // Site-wide: every project's incidents would start clocks from it, so only
      // Jira admins, never roles granted by the project-admin bootstrap (D6).
      return facts.jiraAdmin;
  }
}

/**
 * Whether the caller may record the submission of an obligation, by the kind
 * of decision its regime turns on; null for a hand-added obligation, which
 * belongs to no regime and so to the Compliance Owner.
 */
export function allowsSubmission(facts: AccessFacts, kind: DecisionKind | null): boolean {
  return holdsAny(facts, kind === null ? MANUAL_SUBMITTERS : SUBMITTERS[kind]);
}
