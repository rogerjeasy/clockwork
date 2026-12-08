import { DISCLAIMER } from '@clockwork/shared';

/** Strings every surface shares (DESIGN.md §7). Surface-specific copy lives in each package's copy.ts. */
export const COPY = {
  disclaimer: DISCLAIMER,
  loading: 'Loading',
  retry: 'Try again',
  /** Beside a retryable error the screen is waiting out (useQuery). */
  retrying: 'Trying again in a moment…',
  reference: 'Reference',
  sourcePrefix: 'from',
  error: {
    title: 'Clockwork couldn’t load this',
    network: 'Couldn’t reach Clockwork. Check your connection and try again.',
    unexpected:
      'Clockwork sent an unexpected response. Try again; if it keeps happening, contact your Jira admin.',
  },
  progress: (percent: number) => `${String(percent)}% of the time elapsed`,
  table: {
    showMore: (count: number) => `Show ${String(count)} more`,
  },
  obligation: {
    missingRegulator: 'Regulator not set in the entity profile',
  },
  approval: {
    /** A saved notice still missing approvals: on the board and on the wall (F6.2 R6). */
    awaiting: (roles: string, version: number) =>
      `Awaiting approval: ${roles} · version ${String(version)}`,
  },
  countdown: {
    left: (span: string) => `${span} left`,
    overdue: (span: string) => `Overdue by ${span}`,
    // An undecided obligation's backstop: owed only if the incident is notifiable.
    overdueIfNotifiable: (span: string) => `Overdue if notifiable: ${span}`,
    leftIfNotifiable: (span: string) => `${span} left if notifiable`,
    target: (span: string) => `Target in ${span}`,
    targetPassed: (span: string) => `Target passed ${span} ago`,
  },
  legal: {
    cancel: 'Cancel',
    recordHeading: 'The record this creates',
    irreversible:
      'This is written to the incident’s evidence log and cannot be undone. A correction is a new record.',
  },
  explain: {
    clock: 'Clock',
    status: {
      governing: 'sets the deadline',
      superseded: 'later, so it does not set the deadline',
      lapsed: 'lapsed, because the decision came after it ran out',
      awaiting_anchor: 'not started yet',
    },
    awareness: (at: string) => `Starts at awareness, ${at}`,
    decision: (outcome: string, by: string, at: string) =>
      `Starts at the decision “${outcome}” by ${by}, ${at}`,
    /** A dated event such as an extortion payment: its own time, then who recorded it (ADR-41). */
    decisionPending: 'Starts when the decision is recorded',
    statedEarliest: (at: string, outcome: string) =>
      `Starts at ${at}, the earliest time stated for “${outcome}”`,
    restated: (by: string, at: string) =>
      `The latest decision, by ${by}, states ${at}. The clock keeps the earliest time stated: a correction to an earlier time moves it, a later time never does, so a deadline is never made later.`,
    statedTime: (at: string, outcome: string, by: string, recorded: string) =>
      `Starts at ${at}, the time stated in the decision “${outcome}” by ${by}, recorded ${recorded}`,
    submission: (kind: string, at: string) => `Starts at submission of the ${kind}, ${at}`,
    submissionPending: (kind: string) => `Starts when the ${kind} is submitted`,
    hours: (n: number, at: string) => `+ ${String(n)} h → ${at}`,
    days: (n: number, zone: string, at: string) =>
      `+ ${String(n)} calendar days in ${zone} → ${at}`,
    months: (n: number, zone: string, clamped: boolean, at: string) =>
      `+ ${String(n)} month${n === 1 ? '' : 's'} in ${zone}${clamped ? ', clamped to the month end' : ''} → ${at}`,
    businessDay: (n: number, date: string) => `Business day ${String(n)}: ${date}`,
    skipped: (date: string, why: string) => `${date} skipped: ${why}`,
    weekend: 'weekend',
    timeOfDay: (time: string, zone: string, date: string, at: string) =>
      `Due at ${time} in ${zone} on ${date} → ${at}`,
    yearEnd: (zone: string, date: string, at: string) =>
      `End of the calendar year in ${zone}, ${date} → ${at}`,
    source: (ref: string, version: string) => `Source: ${ref} · rules v${version}`,
    extended: (at: string, by: string, reason: string) =>
      `Extended to ${at}, granted by ${by}: ${reason}`,
    paused: (span: string) => `Paused for ${span} in total, added to the deadline`,
    relief: (at: string, ref: string) => `A deadline on a closed day may be met by ${at} (${ref})`,
    missed: (at: string) =>
      `The deadline ${at} had passed unmet before the obligation was downgraded`,
  },
  state: {
    needs_decision: 'Needs decision',
    not_started: 'Not started',
    running: 'Running',
    due_soon: 'Due soon',
    overdue: 'Overdue',
    paused: 'Paused',
    target: 'Target',
    target_passed: 'Target passed',
    submitted: 'Submitted',
    amended: 'Amended',
    not_required: 'Not required',
    upcoming: 'Upcoming',
  },
  drill: {
    banner: (scenario: string) => `DRILL · ${scenario}`,
    running: (compression: number) =>
      `A Clockwork tabletop exercise. Its clocks run at ${String(compression)}× real time; nothing here is owed to anyone.`,
    ended:
      'This drill has ended: its clocks stand still. The report is on the Clockwork global page, under Drills.',
    stopsAt: 'Stops at the latest',
  },
  regime: {
    /** A regime awaiting its rule-making, such as CIRCIA (ADR-41). */
    pending: 'Awaiting its final rule; starts no clocks yet',
    awaiting: (name: string) => `${name}, awaiting its final rule`,
  },
  noAccess: {
    title: 'You can’t see this',
    body: 'Clockwork shows only what Jira lets you see. Ask your Jira admin or this project’s admin for access.',
  },
} as const;
