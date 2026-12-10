import { NOTICE_COPY } from './notice';
import { INCIDENT_FACTS, isIncidentFactPath, type IncidentFactDefinition } from './rules';

// How the evidence record words each event (F7 V4): one catalogue, so the
// Evidence tab, the PDF in the evidence pack and the Confluence record never
// describe the same event differently.

type FactValue = boolean | number | string | readonly string[];
type FieldCounts = Readonly<Record<'filled' | 'edited' | 'person' | 'missing', number>>;

const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

export const EVIDENCE_COPY = {
  category: {
    fact: 'Fact',
    decision: 'Decision',
    clock: 'Clock',
    obligation: 'Obligation',
    draft: 'Notice',
    approval: 'Approval',
    submission: 'Submission',
    export: 'Export',
    other: 'Other',
  },
  yes: NOTICE_COPY.yes,
  no: NOTICE_COPY.no,
  unknown: 'Unknown',
  atLeast: (value: string) => `at least ${value}`,
  units: {
    hours: (n: string) => `${n} h`,
    minutes: (n: string) => `${n} min`,
    percent: (n: string) => `${n} %`,
    count: (n: string) => n,
    eur: (n: string) => `EUR ${n}`,
    usd: (n: string) => `USD ${n}`,
    gbp: (n: string) => `GBP ${n}`,
  } satisfies Record<NonNullable<IncidentFactDefinition['unit']>, (n: string) => string>,
  decisionKind: {
    classification: 'Classification',
    materiality: 'Materiality',
    data_risk: 'Data risk',
  },
  /** The law-enforcement statement a pause rests on (45 CFR 164.412). */
  statement: { oral: 'Oral', written: 'Written' },
  channel: { portal: 'Regulator portal', email: 'Email', form: 'Form', other: 'Other' },
  format: { pdf: 'PDF', json: 'JSON' },
  /** Who wrote a proposal's words (F5.3). */
  via: { agent: 'AI agent' },
  /** Where in the incident a fact proposal's quote is (ADR-49). */
  quoteSource: {
    description: 'from the description',
    comment: (id: string) => `from comment ${id}`,
  },
  /** Who asked for a regulatory brief (ADR-46). */
  briefFrom: { agent: 'Rovo agent', automation: 'Jira Automation' },
  system: 'Clockwork',
  title: {
    decision: (regime: string, outcome: string) => `${regime}: ${outcome}`,
    paused: (obligation: string) => `Clock paused: ${obligation}`,
    resumed: (obligation: string) => `Clock resumed: ${obligation}`,
    extended: (obligation: string) => `Deadline extended: ${obligation}`,
    /** F13: awareness recorded by a person, every awareness clock follows it. */
    awarenessCorrected: 'Awareness corrected',
    awarenessKept: 'Awareness kept after review',
    added: (label: string) => `Obligation added: ${label}`,
    escalated: (obligation: string, threshold: number) =>
      threshold >= 1
        ? `Owner chased: ${obligation}, deadline reached`
        : `Owner chased: ${obligation}, ${String(Math.round(threshold * 100))} % of the time used`,
    submitted: (obligation: string) => `Submitted: ${obligation}`,
    services: (names: readonly string[]) =>
      names.length === 0 ? 'Affected services cleared' : `Affected services: ${names.join(', ')}`,
    fact: (label: string) => `Fact entered: ${label}`,
    saved: (obligation: string, version: number) =>
      `Notice saved: ${obligation}, version ${String(version)}`,
    exported: (obligation: string, version: number, format: string) =>
      `Notice exported: ${obligation}, version ${String(version)} as ${format}`,
    approved: (obligation: string, version: number, role: string) =>
      `Approved as ${role}: ${obligation}, version ${String(version)}`,
    withdrawn: (obligation: string, version: number, role: string) =>
      `Approval withdrawn as ${role}: ${obligation}, version ${String(version)}`,
    requested: (obligation: string, version: number) =>
      `Approval requested: ${obligation}, version ${String(version)}`,
    unposted: 'Approval request not posted',
    reminderUnposted: (count: number) =>
      count === 1 ? 'Reminder not posted' : `${String(count)} reminders not posted`,
    /** F5.3: words an agent proposed; a proposal, never a value. */
    proposed: (obligation: string, field: string, via: string) =>
      `Proposal by ${via}: ${obligation}, field ${field}`,
    proposalDismissed: 'Proposal dismissed',
    /** ADR-49: fact values an agent read in the incident; proposals, never facts. */
    factsProposed: (n: number, via: string) => `Proposal by ${via}: ${plural(n, 'fact', 'facts')}`,
    factProposalDismissed: 'Fact proposal dismissed',
    pack: 'Evidence pack exported',
    /** ADR-46: the brief went into the incident as an internal comment. */
    brief: 'Regulatory brief posted',
    drillStarted: (scenario: string) => `DRILL started: ${scenario}`,
    drillEnded: 'DRILL ended',
    demo: 'Demo data: this incident was created by the Northwind demo',
    unknown: (type: string) => `Recorded: ${type}`,
  },
  detail: {
    decision: 'Decision',
    entities: 'Legal entities',
    /** When the decided event happened, as stated (ADR-42). */
    occurredAt: 'Event time stated',
    rationale: 'Rationale',
    /** Four-eyes waived on demo data (ADR-52). */
    fourEyes: 'Four-eyes',
    fourEyesWaivedDemo: 'Waived: demo data, approved by its author',
    ruleVersion: 'Rule version',
    factsHash: 'Facts hash',
    reviewed: 'Facts reviewed',
    notReviewed: 'No: recorded from the Clocks tab, without the Classify tab',
    facts: 'Facts on record',
    reason: 'Reason',
    pausedAt: 'Paused at',
    resumedAt: 'Resumed at',
    /** A law-enforcement delay (45 CFR 164.412, ADR-41). */
    statement: 'Law-enforcement statement',
    until: 'Until',
    alsoPaused: 'Also paused',
    alsoResumed: 'Also resumed',
    newDue: 'New deadline',
    awarenessAt: 'Awareness',
    awarenessWas: 'Was',
    signsCited: 'Signs cited',
    sourcesUnavailable: 'Sources not readable then',
    signsHash: 'Signs hash',
    proposedText: 'Proposed text',
    basis: 'Written from',
    proposal: 'Proposal',
    accepted: 'Proposals taken in',
    acceptedProposal: 'Accepted proposal',
    /** A proposed fact, and the legal entity it is about. */
    proposedFact: (label: string, entity: string | null) =>
      entity ? `${label} · ${entity}` : label,
    /** A proposed value with the incident's words it was read from. */
    proposedValue: (value: string, source: string, quote: string) =>
      `${value} · ${source}: "${quote}"`,
    due: 'Due',
    counterpart: 'Recipient',
    owner: 'Owner',
    contract: 'Contract clause',
    mentioned: 'Asked',
    submittedAt: 'Sent',
    recordedAt: 'Recorded',
    channel: 'Channel',
    reference: 'Reference',
    versionFiled: 'Version filed',
    contentHash: 'Content hash',
    withoutApproval: 'Filed without the approval of',
    value: 'Value',
    entity: 'Legal entity',
    note: 'Note',
    form: 'Form',
    fields: 'Fields',
    masked: 'Flagged details masked',
    comment: 'Comment',
    roles: 'Roles asked for',
    unposted: 'Jira refused the comment, so nobody was asked.',
    reminderUnposted: 'Jira refused the comment, so nobody was chased.',
    reminderFor: 'Reminder for',
    covers: 'Covers',
    briefFrom: 'Posted from',
    commentId: 'Jira comment',
    drillTime: 'Clocks run at',
    stopsBy: 'Stops at the latest (real time)',
    endedAt: 'Ended (real time)',
    drillEntities: 'Legal entities exercised',
    allEntities: 'Every legal entity',
    demoRole: 'Demo incident',
    requestedBy: 'Demo loaded by',
    demoNote:
      'Fictional. Events the demo recorded carry the time the demo ran, not a real timeline; anything people record here later is theirs.',
  },
  drillTime: (compression: number) => `${String(compression)}× real time`,
  drillEnd: {
    ended: 'Ended by a person',
    completed: 'Every obligation was closed',
    time_limit: 'The time limit was reached',
  },
  demoRole: {
    live: 'The live incident for the walkthrough',
    history_major: 'A past incident: DORA major, reported',
    history_minor: 'A past incident: not reportable',
  },
  derived: 'Back to the derived value',
  unknownEntry: 'Marked unknown',
  version: (n: number) => `Version ${String(n)}`,
  fields: (counts: FieldCounts) => {
    const parts = [
      counts.filled > 0 ? `${String(counts.filled)} filled from facts` : null,
      counts.edited > 0 ? `${String(counts.edited)} edited` : null,
      counts.person > 0 ? `${String(counts.person)} written by a person` : null,
      counts.missing > 0 ? `${String(counts.missing)} empty` : null,
    ].filter((part) => part !== null);
    return parts.length === 0 ? 'No fields' : parts.join(', ');
  },
  factsCount: (n: number) => plural(n, 'fact', 'facts'),
  covers: (seq: number) => (seq === 1 ? 'Event 1' : `Events 1 to ${String(seq)}`),
  report: {
    title: (issueKey: string) => `Evidence record · ${issueKey}`,
    incident: 'Incident',
    awareness: 'Awareness',
    generated: 'Generated',
    generatedBy: (at: string, name: string) => `${at} by ${name}`,
    events: 'Events',
    head: 'Chain head',
    verification: 'Verification',
    valid: 'Every hash recomputed and matched.',
    empty: 'Nothing recorded yet.',
    broken: {
      sequence_gap: (seq: number) =>
        `Broken at event ${String(seq)}: an event is missing before it.`,
      broken_link: (seq: number) =>
        `Broken at event ${String(seq)}: it does not follow the event before it.`,
      hash_mismatch: (seq: number) =>
        `Broken at event ${String(seq)}: its content does not match its hash.`,
    },
    footer: (hash: string) => `Evidence chain hash as of this record: ${hash}`,
    obligations: 'Obligations and outcomes',
    decisions: 'Decision records',
    timeline: 'Timeline',
    submitted: (at: string, channel: string, reference: string | null) =>
      `Submitted ${at} via ${channel}${reference ? `, reference ${reference}` : ''}`,
    notRequired: (outcome: string) => `Not required: ${outcome}`,
    missed: (due: string) => `Missed (due ${due}), then not required`,
    awaitingDecision: (due: string | null) =>
      due ? `Awaiting decision, provisional deadline ${due}` : 'Awaiting decision',
    open: (due: string | null) => (due ? `Open, due ${due}` : 'Open'),
    overdue: (due: string) => `Overdue since ${due}`,
    decidedBy: (name: string, at: string) => `${name}, ${at}`,
    fact: (label: string, entity: string | null, value: string) =>
      `${label}${entity ? ` (${entity})` : ''}: ${value}`,
    heading: (seq: number, at: string, category: string, actor: string) =>
      `#${String(seq)} · ${at} · ${category} · ${actor}`,
    line: (label: string, value: string) => `${label}: ${value}`,
    none: 'None.',
    pageTitle: (issueKey: string) => `${issueKey} · Regulatory Record`,
    openIncident: (issueKey: string) => `Open ${issueKey} in Jira`,
    generatedByClockwork: 'Generated by Clockwork.',
    recipientHeader: 'Recipient',
    obligationHeader: 'Obligation',
    outcomeHeader: 'Outcome',
    recipient: (counterpart: string, outcome: string) => `To ${counterpart}. ${outcome}`,
    decided: (by: string) => `Decided by ${by}`,
    facts: 'Facts it rested on',
    hash: (hash: string) => `Hash ${hash}`,
    demoBanner:
      'DEMO DATA. This incident is fictional: it was created by Clockwork’s Northwind demo. Nothing here is a real incident, decision or filing.',
    demoFooter: (footer: string) => `Demo data, not a legal record. ${footer}`,
    approximated:
      'Some characters are written without accents or as "?" in this PDF; evidence-log.json has the exact text.',
  },
  record: {
    spaceName: 'Regulatory Records',
    spaceDescription:
      'Kept by Clockwork: one page per incident with its evidence record and evidence pack. Readable by the groups mapped to the evidence roles.',
    pageVersion: (seq: number) => `Evidence up to event ${String(seq)}`,
    notConnected:
      'Clockwork is not connected to Confluence on this site. A site admin can connect it in Connected apps.',
    noFreeKey:
      'Spaces with the keys Clockwork uses (CWRR to CWRR9) already exist and Clockwork did not create them, so it keeps no Confluence record. A Confluence admin can free one of those keys.',
    privateSpace:
      'This site has no Confluence space roles yet, so the space is private to Clockwork. A Confluence admin gives access in the space’s settings.',
    commentLead: 'Clockwork keeps this incident’s regulatory record in Confluence: ',
    commentTail:
      '. It is restricted to the evidence roles and updated as evidence is recorded; notices and packs are attached there, not here.',
  },
  /** Shown in place of a notice's field values: they belong in the Drafts tab (F7 V3). */
  withheld: 'Withheld here: the text is in the Drafts tab and the evidence pack.',
} as const;

/** A hash as the record prints it: its first eight characters. */
export function shortHash(hash: string): string {
  return `${hash.slice(0, 8)}…`;
}

function numberText(value: number, definition: IncidentFactDefinition | undefined): string {
  const text = new Intl.NumberFormat('en', { maximumFractionDigits: 2 }).format(value);
  return definition?.unit ? EVIDENCE_COPY.units[definition.unit](text) : text;
}

const choice = (definition: IncidentFactDefinition | undefined, id: string) =>
  definition?.options?.find((option) => option.id === id)?.label ?? id;

/**
 * A recorded fact's value in words: "Yes", "3 h", "at least 5", "Availability,
 * Integrity". Paths are plain text in the record, so a fact this version does
 * not know is shown as it was recorded.
 */
export function factValueText(
  path: string,
  value: FactValue | null,
  bound: 'exact' | 'at_least' = 'exact',
): string {
  if (value === null) return EVIDENCE_COPY.unknown;
  const definition = isIncidentFactPath(path) ? INCIDENT_FACTS[path] : undefined;
  if (typeof value === 'boolean') return value ? EVIDENCE_COPY.yes : EVIDENCE_COPY.no;
  if (typeof value === 'number') {
    const text = numberText(value, definition);
    return bound === 'at_least' ? EVIDENCE_COPY.atLeast(text) : text;
  }
  if (typeof value === 'string') return choice(definition, value);
  return value.length === 0
    ? EVIDENCE_COPY.no
    : value.map((id) => choice(definition, id)).join(', ');
}
