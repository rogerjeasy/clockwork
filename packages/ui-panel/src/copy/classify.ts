import { EVIDENCE_COPY } from '@clockwork/shared';

/** Classify tab copy (DESIGN.md S3, F2 D12). Part of PANEL_COPY, the panel's one catalogue. */
export const CLASSIFY_COPY = {
  region: 'Classification',
  regimes: 'Assessments',
  facts: 'Facts',
  incident: 'The incident',
  showMore: (count: number) =>
    count === 1 ? 'Show 1 more fact' : `Show ${String(count)} more facts`,
  showFewer: 'Show only the facts that matter now',
  editFact: (label: string) => `Edit ${label}`,
  edit: 'Edit',
  needed: 'Needed',
  yes: 'Yes',
  no: 'No',
  unknown: 'Unknown',
  atLeast: (value: string) => `at least ${value}`,
  units: EVIDENCE_COPY.units,
  source: {
    impact: 'Derived from the Impact tab',
    incident: 'Counted from awareness',
    profile: 'Derived from the entity profile',
    entered: (name: string, at: string) => `Entered by ${name}, ${at}`,
    /** ADR-49: a value a person took in from an agent's proposal. */
    fromProposal: (name: string, at: string, agentRunBy: string) =>
      `Confirmed by ${name}, ${at}, from a proposal by an AI agent run by ${agentRunBy}`,
    forcedUnknown: (name: string, at: string) => `Marked unknown by ${name}, ${at}`,
    unknown: 'Not known yet',
  },
  verdict: {
    met: (outcome: string) => `Meets the criteria: ${outcome}`,
    not_met: (outcome: string) => `Does not meet them on the facts so far: ${outcome}`,
    unknown: 'Facts needed to assess',
    judgement: 'Your judgement: these are the factors',
  },
  assessmentNote: 'Assessment from the rules, not a decision.',
  verdictShort: {
    met: 'Criteria met',
    not_met: 'Not met',
    unknown: 'Facts needed',
    judgement: 'Judgement',
  },
  showTests: (count: number) => `Show the ${String(count)} tests`,
  hideTests: 'Hide the tests',
  forEntities: (names: string) => `For ${names}`,
  status: {
    met: 'Met',
    not_met: 'Not met',
    unknown: 'Unknown',
    not_applicable: 'Not applicable',
  },
  factsNeeded: 'Facts that could change this',
  factors: 'Factors still open',
  enter: (label: string) => `Enter ${label}`,
  /** The button beside a named fact; `enter` is its accessible name. */
  enterShort: 'Enter',
  moreNeeded: (count: number) => `Show ${String(count)} more`,
  pointsTowards: (outcome: string) => `Points towards: ${outcome}`,
  reading: 'Clockwork’s reading',
  notes: 'Notes',
  showNotes: 'Show notes and Clockwork’s reading',
  hideNotes: 'Hide notes',
  rulesVersion: (version: string) => `Rules v${version}`,
  decided: (outcome: string, at: string, by: string) => `Decided: ${outcome} · ${at} by ${by}`,
  recordDecision: 'Record decision…',
  empty: {
    title: 'No regime with a classification checklist applies to this incident',
    description: 'Check the entity profile, or record a decision from the Clocks tab.',
  },
  dialog: {
    freeText: 'In a few words, or the key of the problem record',
    entity: (name: string) => `For ${name}`,
    choose: 'What do you know?',
    value: 'Enter a value',
    unknown: 'Unknown',
    derived: 'Use what Clockwork derives',
    number: (unit: string) => `Value (${unit})`,
    note: 'Note (optional)',
    noteHelp: 'Where the value comes from. It is kept with the evidence.',
    recordValue: 'Value',
    confirm: 'Save fact',
  },
  /** A value an agent proposed for a fact (ADR-49): a proposal, never a fact, until accepted. */
  proposal: {
    heading: 'Proposal',
    label: (fact: string) => `Proposal for ${fact}`,
    value: (value: string) => `Proposed value: ${value}`,
    from: { description: 'From the description', comment: 'From a comment' },
    openComment: 'Open the comment',
    by: (person: string, at: string) => `From an AI agent run by ${person}, ${at}`,
    differs: 'Differs from the recorded value',
    notYet: 'Not a fact until a person accepts it. Accepting records it in your name.',
    acceptShort: 'Accept',
    accept: (fact: string) => `Accept the proposed value for ${fact}`,
    dismissShort: 'Dismiss',
    dismiss: (fact: string) => `Dismiss the proposed value for ${fact}`,
    accepted: (fact: string) => `${fact} recorded from the proposal`,
    dismissed: 'Proposal dismissed',
    someone: 'someone whose name Jira did not give',
  },
  starts: 'If you confirm now, this starts',
  startsNothing: 'This outcome starts no clock.',
  startLine: (label: string, counterpart: string, due: string) =>
    `${label} to ${counterpart}, due ${due}`,
  /** A clock that runs from the time the decision states (ADR-42), before a time is entered. */
  startStated: (label: string, counterpart: string, hours: number | null, latest: string) =>
    `${label} to ${counterpart}: ${hours === null ? '' : `${String(hours)} h `}from the time you state, so due by ${latest} at the latest`,
  startPassed: (label: string, counterpart: string, due: string) =>
    `${label} to ${counterpart}, due ${due}: already passed`,
  checklist: 'Checklist assessment',
  forEntity: (entity: string, text: string) => `${entity}: ${text}`,
  /** Recurring incidents (ADR-54, DORA RTS 2024/1772 Art. 8(2)). */
  recurring: {
    title: (regime: string) => `Recurring incidents (${regime})`,
    rule: (count: number, months: number, outcome: string) =>
      `Incidents that are not major alone count as one ${outcome.toLowerCase()} when ${String(count)} or more within ${String(months)} months share the apparent root cause and together meet the criteria. Check monthly.`,
    noRootCause:
      'Record the apparent root cause to compare this incident with earlier ones that share it.',
    recordRootCause: 'Record root cause',
    rootCause: (cause: string) => `Apparent root cause: ${cause}`,
    editRootCause: 'Edit the apparent root cause',
    excluded:
      'Outside this rule: a microenterprise, or an entity under the simplified ICT risk framework (DORA Art. 16(1)).',
    majorAlone: 'Already decided major for this entity, so it is reported as such.',
    outOfWindow: (months: number) =>
      `This incident occurred more than ${String(months)} months ago, so it is outside the period recurring incidents are counted over.`,
    tooFew: (since: string) =>
      `No other incident with this root cause, decided not major, since ${since}. One incident is not recurring.`,
    together: {
      met: (count: number, outcome: string) =>
        `Together, these ${String(count)} incidents meet the criteria: ${outcome}`,
      not_met: (count: number) =>
        `Together, these ${String(count)} incidents do not meet the criteria on the facts so far`,
      unknown: (count: number) =>
        `Facts needed to assess these ${String(count)} incidents together`,
    },
    occurrence: (issueKey: string, aware: string) => `${issueKey}, aware ${aware}`,
    thisIncident: (text: string) => `${text} (this incident)`,
    occurrences: 'Incidents counted, oldest first',
    metTogether: (tests: string) => `Met together: ${tests}`,
    showFacts: 'Show the combined facts',
    hideFacts: 'Hide the combined facts',
    note: 'Assessment from the rules, not a decision. Each earlier incident brings the facts its not-major decision rested on. To report them as one, record the decision in the assessment above; the final report names the first occurrence (fields 4.15 and 4.16).',
    capped:
      'More incidents were created in this period than Clockwork reads at once, so some may be missing.',
    failedTitle: 'Recurring incidents not assessed',
  },
} as const;
