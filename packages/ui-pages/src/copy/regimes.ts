import type { FactPath, IncidentFactPath } from '@clockwork/shared/rules';
import { list, plural } from './plural';

/** Copy for the Regime Library (F1.3, DESIGN.md §7). */
export const REGIMES_COPY = {
  title: 'Regime library',
  intro:
    'The regimes this version of Clockwork ships, the law behind every clock. Each applies to the legal entities your entity profile says it covers.',
  readOnly:
    'Rules come with Clockwork updates, each tested against the law’s own examples. A regime applies when the entity profile says so: to change what applies, change an entity’s sector or jurisdictions.',
  columns: {
    regime: 'Regime',
    jurisdiction: 'Jurisdiction',
    version: 'Rule version',
    inForce: 'In force',
    here: 'For your entities',
  },
  since: (date: string) => `Since ${date}`,
  between: (from: string, to: string) => `${from} to ${to}`,
  open: 'View',
  openLabel: (name: string) => `View ${name}`,
  back: 'All regimes',
  none: 'This version of Clockwork ships no regime.',
  here: {
    applies: (entities: readonly string[]) => `Applies to ${list(entities)}`,
    upcoming: (entities: readonly string[], date: string) => `From ${date} for ${list(entities)}`,
    /** A regime awaiting its rule-making (ADR-41): no date to give yet. */
    pending: (entities: readonly string[]) =>
      `Once its final rule takes effect, for ${list(entities)}`,
    none: 'Does not apply to your entities',
    noProfile: 'No entity profile yet',
  },
  sections: {
    applies: 'When it applies',
    decision: 'The decision that starts it',
    tests: 'What the law tests',
    notices: 'Notices',
    escalation: 'Reminders',
    sources: 'Sources',
    json: 'Rule document',
  },
  decisionKinds: {
    classification: 'Classification',
    materiality: 'Materiality determination',
    data_risk: 'Risk to people’s data',
  },
  decidedAs: (kind: string) => `${kind}, decided by a person, with one of these outcomes:`,
  notifiable: 'a notice is owed',
  notNotifiable: 'no notice is owed',
  eventTime: (event: string) =>
    `A decision that a notice is owed also states a time, and its clocks run from it: ${event}.`,
  judgement: 'The tests are factors for the person deciding; none decides alone.',
  rule: 'The law’s tests decide: Clockwork shows which are met, and the person confirms.',
  reading: (text: string) => `Clockwork’s reading: ${text}`,
  noTests: 'The person deciding records the outcome; the rule names no tests.',
  noNotices: 'No notice is modelled yet. Clockwork lists the regime so it is never silent.',
  unreadable: {
    title: 'This rule cannot be shown',
    body: 'This page cannot read the rule document Clockwork sent. Reload the page; the clocks still use the rule.',
  },
  notice: {
    to: (counterpart: string) => `To ${counterpart}`,
    regulator: (regime: string) => `the ${regime} regulator named in the entity profile`,
    owner: (role: string) => `Owner: ${role}`,
    approvals: (roles: readonly string[]) =>
      roles.length === 0 ? 'No approval required' : `Approved by ${list(roles)}`,
    when: (outcomes: readonly string[]) => `Required when the outcome is ${list(outcomes)}`,
    whenNotifiable: 'Required whenever a notice is owed',
    only: (condition: string) => `Only for an entity where: ${condition}`,
  },
  clock: {
    hours: (n: number) => plural(n, 'hour', 'hours'),
    days: (n: number) => plural(n, 'calendar day', 'calendar days'),
    businessDays: (n: number, calendar: string) =>
      `${plural(n, 'business day', 'business days')} (${calendar})`,
    months: (n: number) => plural(n, 'month', 'months'),
    awareness: 'from awareness of the incident',
    decision: 'from the decision',
    /** HIPAA's annual log, 45 CFR 164.408(c). */
    yearEnd: 'after the end of the calendar year of discovery',
    statedTime: (event: string) => `from the time stated in the decision: ${event}`,
    submission: (notice: string) => `from filing the ${notice}`,
    at: (time: string) => `, due at ${time} in the regulator’s time zone`,
    backstop:
      'A backstop: it sets the deadline only if the decision is recorded before it runs out; a decision recorded later starts the other clock instead.',
    soft: 'A target, not a statutory deadline: it never goes overdue.',
    pausable: 'Can be paused where the law allows, such as on a law-enforcement request.',
    earliest: 'Due at the earliest of these.',
  },
  relief: (time: string) =>
    `If the deadline falls on a closed day, the notice may be filed by ${time} on the next working day.`,
  reliefExcept: 'Not for:',
  escalation: (percentages: readonly string[]) =>
    `Owners are reminded at ${list(percentages)} of the time.`,
  showJson: 'Show the rule document',
  hideJson: 'Hide the rule document',
  jsonHelp: (version: string) =>
    `Version ${version}, as Clockwork validated it. Integrators and auditors can read every rule here.`,
  facts: {
    'entity.sectorTags': 'Sector',
    'entity.jurisdictions': 'Jurisdiction',
    'entity.country': 'Country',
    'entity.annualTurnoverEur': 'Annual turnover (EUR)',
  } satisfies Record<Exclude<FactPath, IncidentFactPath>, string>,
  predicate: {
    all: 'All of these:',
    any: 'Any of these:',
    not: 'Not:',
    anyOf: (fact: string, values: string) => `${fact} is any of: ${values}`,
    noneOf: (fact: string, values: string) => `${fact} is none of: ${values}`,
    eq: (fact: string, value: string) => `${fact} is ${value}`,
    yes: 'yes',
    no: 'no',
    gt: (fact: string, value: string) => `${fact} is more than ${value}`,
    gte: (fact: string, value: string) => `${fact} is at least ${value}`,
    lt: (fact: string, value: string) => `${fact} is less than ${value}`,
    lte: (fact: string, value: string) => `${fact} is at most ${value}`,
  },
} as const;
