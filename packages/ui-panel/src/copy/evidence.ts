import { EVIDENCE_COPY } from '@clockwork/shared';

/** Evidence tab copy (DESIGN.md S8, F7.1). Part of the panel's one catalogue; events are worded by EVIDENCE_COPY. */
export const EVIDENCE_TAB_COPY = {
  region: 'Evidence',
  intro:
    'Every fact, decision, notice, approval and submission on this incident, in the order it was recorded. Each entry is chained to the one before it by its hash.',
  empty: {
    title: 'Nothing recorded yet',
    description:
      'Evidence appears here as soon as someone records a fact, a decision or a notice on this incident.',
  },
  omitted: (n: number) =>
    n === 1
      ? 'One older event is not shown here; the evidence pack holds every event.'
      : `${String(n)} older events are not shown here; the evidence pack holds every event.`,
  by: (name: string) => `by ${name}`,
  system: EVIDENCE_COPY.system,
  category: EVIDENCE_COPY.category,
  showDetails: 'Details',
  hideDetails: 'Hide details',
  detailsLabel: (title: string) => `Details of ${title}`,
  recordedData: 'Recorded data',
  noDetails: 'Nothing more was recorded with this event.',
  hash: {
    /** Names the button after the shortened hash it shows (WCAG 2.5.3); the full one is copied. */
    label: (shown: string) => `Copy hash ${shown}`,
    copied: 'Hash copied',
    failed: 'Could not copy. Select the hash in the details to copy it.',
  },
  replay: {
    heading: 'Replay',
    help: 'See the clocks exactly as they stood right after each recorded event, rebuilt from the chain by the same engine. Use it to show a supervisor what the team knew, and what it owed, at every step.',
    open: 'Replay the clocks',
    close: 'Close replay',
    region: 'Replay of the clocks',
    steps: 'Recorded events',
    step: (n: number, total: number) => `Event ${String(n)} of ${String(total)}`,
    stepLabel: (n: number, title: string, when: string) => `Event ${String(n)}, ${when}: ${title}`,
    previous: 'Previous event',
    next: 'Next event',
    recorded: 'Recorded',
    awareness: 'Awareness',
    clocks: 'Clocks at this point',
    noClocks: 'No clock was running yet at this point.',
    due: (when: string) => `Due ${when}`,
    noDue: 'No deadline yet',
    owes: (entity: string, counterpart: string) => `${entity} to ${counterpart}`,
    changed: 'Changed here',
    omitted: (n: number) =>
      `The replay covers the first events only; ${String(n)} later ${n === 1 ? 'event is' : 'events are'} in the evidence pack.`,
    basis: 'Rebuilt with the entity profile and rules in force today, from the events as recorded.',
  },
  verify: {
    button: 'Verify chain',
    valid: (events: number, head: string) =>
      `Chain verified: all ${String(events)} hashes recomputed and matched. Last hash ${head}`,
    empty: 'Nothing to verify yet.',
    brokenTitle: 'The evidence chain is broken',
    broken: EVIDENCE_COPY.report.broken,
    brokenHelp:
      'A stored event was changed, removed or reordered after it was recorded. Tell your Compliance Owner; the evidence pack shows the chain as stored.',
    at: (when: string) => `Checked ${when}`,
  },
  pack: {
    button: 'Export evidence pack',
    help: 'A ZIP for supervisors and auditors: the record as a PDF, the filed notices, the decision records and the full log, with how to verify it.',
    done: (filename: string, files: number) =>
      `Evidence pack ${filename} downloaded, with ${String(files)} files. The export is recorded as evidence.`,
    again: 'Download again',
  },
  record: {
    open: 'Open Confluence record',
    ready: (when: string) => `The Confluence record was updated ${when}.`,
    pending: 'The Confluence record is being brought up to date.',
    update: 'Update now',
    queued: 'Update queued. The Confluence record follows within a minute.',
    restricted:
      'This incident has a Jira security level, so Clockwork keeps no Confluence record of it: the Regulatory Records space’s readers might not be allowed to see it. Its evidence and pack stay here.',
    notConnectedTitle: 'Confluence record unavailable',
    notConnected: `${EVIDENCE_COPY.record.notConnected} The evidence here and in the pack is complete either way.`,
  },
  demo: {
    title: EVIDENCE_COPY.title.demo,
    body: EVIDENCE_COPY.report.demoBanner,
  },
  degraded: {
    peopleTitle: 'Names unavailable',
    peopleBody: 'Jira did not return people’s names, so the record shows account ids.',
  },
} as const;
