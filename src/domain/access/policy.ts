import type { Role } from '@clockwork/shared';
import type { DecisionKind } from '@clockwork/shared/rules';

/** Every action a caller can be allowed to take. Each callable names exactly one. */
export type Capability =
  | 'incident.view'
  | 'decision.record'
  | 'clock.pauseExtend'
  | 'obligation.addManual'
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
    case 'clock.pauseExtend':
    case 'obligation.addManual':
      return holdsAny(facts, CLOCK_KEEPERS);
    case 'profile.useDemo':
      // Site-wide: every project's incidents would start clocks from it, so only
      // Jira admins, never roles granted by the project-admin bootstrap (D6).
      return facts.jiraAdmin;
  }
}
