import { roleSchema, type Role } from '@clockwork/shared';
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
  | 'facts.enter'
  | 'draft.view'
  | 'draft.edit'
  | 'draft.approve'
  | 'settings.manage'
  | 'settings.view'
  | 'profile.edit'
  | 'catalogue.edit'
  | 'evidence.view'
  | 'evidence.export'
  | 'drill.run'
  | 'portfolio.view'
  | 'awareness.record'
  | 'awareness.correct';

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
// Notices carry incident detail and sometimes personal data (ADR-7): Compliance
// and Legal draft every regime's, the DPO data-risk ones, the Account Owner
// contract notices (F5 D6).
const DRAFTERS: Record<DecisionKind, readonly Role[]> = {
  classification: ['compliance', 'legal'],
  materiality: ['compliance', 'legal'],
  data_risk: ['compliance', 'legal', 'dpo'],
};
const MANUAL_DRAFTERS: readonly Role[] = ['compliance', 'legal'];
const CONTRACT_DRAFTERS: readonly Role[] = ['compliance', 'legal', 'account'];
const ANY_DRAFTER: readonly Role[] = [
  ...new Set([...Object.values(DRAFTERS).flat(), ...CONTRACT_DRAFTERS]),
];
const ANY_SUBMITTER: readonly Role[] = [
  ...new Set([...Object.values(SUBMITTERS).flat(), ...MANUAL_SUBMITTERS, ...CONTRACT_SUBMITTERS]),
];

// The evidence record and its pack go to those who answer to a supervisor or
// audit them (DESIGN.md §4, F7 V1); the Account Owner keeps the customer notices.
const EVIDENCE_READERS: readonly Role[] = ['compliance', 'legal', 'dpo', 'executive', 'auditor'];

// The portfolio reports how the organisation meets its deadlines (F11, ADR-40):
// to those who own compliance, answer to the board or audit it.
const PORTFOLIO_READERS: readonly Role[] = ['compliance', 'executive', 'auditor'];

// Awareness anchors most statutory clocks: the Compliance Owner keeps it (F13).
const AWARENESS_KEEPERS: readonly Role[] = ['compliance'];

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
    case 'draft.view':
    case 'draft.edit':
      // Without the obligation in hand, anyone who may draft some notice
      // qualifies; the service then checks it with `allowsDraft`.
      return holdsAny(facts, ANY_DRAFTER);
    case 'draft.approve':
      // An approver must be able to read the notice; which role approves it is
      // the obligation's rule, checked by the service (F6 A2).
      return holdsAny(facts, ANY_DRAFTER);
    case 'profile.useDemo':
      // Site-wide: every project's incidents would start clocks from it, so only
      // Jira admins, never roles granted by the project-admin bootstrap (D6).
      return facts.jiraAdmin;
    case 'settings.view':
      // Site-wide settings anyone may read: the entity profile (whom the company
      // reports to) and the impact catalogue, which the Impact tab shows anyway (F1.1 P2, F1.2 C2).
      return true;
    case 'settings.manage':
      // Who holds which role is the Jira admin's call, made in Jira settings (F1.1 P1).
      return facts.jiraAdmin;
    case 'profile.edit':
      // Site-wide like the demo profile, but compliance work: a Compliance Owner
      // may edit it too, when the facts are site roles, granted through a group (P2).
      return facts.jiraAdmin || facts.roles.includes('compliance');
    case 'awareness.record':
      // Before the first decision, awareness is a fact a responder may record
      // (PRODUCT principle 2); the service asks for `awareness.correct` after it.
      return facts.canEditIssues || holdsAny(facts, AWARENESS_KEEPERS);
    case 'awareness.correct':
      // Once a decision rests on it, or when it would move later than the
      // ticket, awareness is the Compliance Owner's to change (F13, ADR-44).
      return holdsAny(facts, AWARENESS_KEEPERS);
    case 'evidence.view':
    case 'evidence.export':
      return holdsAny(facts, EVIDENCE_READERS);
    case 'drill.run':
      // A drill creates an incident and runs the response process: the Compliance
      // Owner's exercise to organise (F10), and the Jira admin's.
      return facts.jiraAdmin || facts.roles.includes('compliance');
    case 'portfolio.view':
      // Jira admins too: they set Clockwork up and check that it works.
      return facts.jiraAdmin || holdsAny(facts, PORTFOLIO_READERS);
    case 'catalogue.edit':
      // Site-wide like the profile: services are compliance work, customers and
      // their contract clauses the Account Owner's (F1.2 C2).
      return facts.jiraAdmin || holdsAny(facts, ['compliance', 'account']);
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

/**
 * Whether the caller may view and edit an obligation's notice, by the kind of
 * decision its regime turns on; null for a hand-added obligation, which the
 * Account Owner may draft too when it tracks a contract clause (F5 D6).
 */
export function allowsDraft(
  facts: AccessFacts,
  kind: DecisionKind | null,
  tracksContract = false,
): boolean {
  if (kind !== null) return holdsAny(facts, DRAFTERS[kind]);
  return holdsAny(facts, tracksContract ? CONTRACT_DRAFTERS : MANUAL_DRAFTERS);
}

/**
 * The roles a check admits, each held on its own: who may act, asked of this
 * one policy, so the agent and the brief name exactly whom the server lets act.
 */
export function rolesAdmitted(check: (facts: AccessFacts) => boolean): Role[] {
  return roleSchema.options.filter((role) =>
    check({ roles: [role], jiraAdmin: false, canEditIssues: false }),
  );
}
