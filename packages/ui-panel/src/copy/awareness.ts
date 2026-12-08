import type { SignalKind, SignalSource } from '@clockwork/shared';

// F13 Awareness forensics. Clockwork shows where the earliest sign is and what
// it would do; a person says when the organisation became aware.

/** "14 min", "2 h 5 min", "1 d 3 h". */
export function gapText(minutes: number): string {
  if (minutes < 60) return `${String(minutes)} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    const rest = minutes % 60;
    return rest === 0 ? `${String(hours)} h` : `${String(hours)} h ${String(rest)} min`;
  }
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  return rest === 0 ? `${String(days)} d` : `${String(days)} d ${String(rest)} h`;
}

export const AWARENESS_COPY = {
  line: {
    region: 'Awareness',
    at: (at: string) => `Awareness ${at}`,
    basis: {
      created: 'incident created',
      corrected: (by: string) => `corrected by ${by}`,
      kept: (by: string) => `kept after review by ${by}`,
    },
    checking: 'Checking for earlier signs…',
    consistent: 'No earlier sign found',
    reviewed: 'Earlier signs reviewed',
    drill: 'Fixed for the drill',
    /** A source that failed or timed out: a gap in the answer, worth trying again. */
    unread: (names: string) => `Could not read ${names}`,
    // Sources this site does not offer (no access, not connected, feature off) are
    // normal on a fresh site, so they are listed calmly, apart from failures.
    checked: (names: string) => `Checked: ${names}.`,
    notOnSite: (names: string) => `Not on this site: ${names}.`,
    /** Each source in the line's words; the incident itself is the baseline, not a check. */
    sourceName: {
      incident: null,
      comment: 'description, comments',
      linked_issue: 'linked work',
      alert: 'JSM alerts',
      confluence: 'Confluence',
      pull_request: 'Teamwork Graph',
      deployment: 'Teamwork Graph',
    } satisfies Record<SignalSource, string | null>,
    failed: 'Could not check for earlier signs.',
    retry: 'Try again',
    earlier: (gap: string) => `Earlier sign ${gap} before awareness`,
    earliest: (at: string, what: string) => `${at}: ${what}`,
    effects: (count: number) =>
      count === 0
        ? 'No deadline would move.'
        : count === 1
          ? '1 deadline would be earlier if awareness were then.'
          : `${String(count)} deadlines would be earlier if awareness were then.`,
    review: 'Review awareness',
    details: 'Review signs',
    someone: 'someone',
  },
  dialog: {
    title: 'When did you become aware?',
    intro:
      'Most notification clocks run from awareness. Clockwork found these signs; you decide what they mean. Every clock follows what you record, and the evidence keeps your reason.',
    signals: 'Signs, earliest first',
    noSignals: 'No sign before the ticket was raised.',
    notOnSite: 'Not on this site',
    failed: 'Could not read',
    sources: 'Sources',
    strength: {
      baseline: 'Baseline',
      person: 'A person acted',
      system: 'A system knew',
      context: 'Context',
    },
    open: 'Open',
    by: (who: string) => `by ${who}`,
    effectsTitle: 'If awareness were the earliest sign',
    effectsNone: 'No deadline would change.',
    dueChange: (before: string, after: string) => `${before} → ${after}`,
    choice: 'Record awareness as',
    earliestChoice: (at: string) => `The earliest sign, ${at}`,
    otherChoice: 'Another time',
    keep: (at: string) => `Keep ${at}`,
    keepHelp:
      'Say why the earlier signs did not make you aware, for example an alert that was noise.',
    otherHelp: 'Use the time a person first understood this could be a reportable incident.',
    reason: 'Reason',
    reasonHelp: 'At least 10 characters. Kept in the evidence; a supervisor may read it.',
    confirm: 'Record awareness',
    record: {
      current: 'Awareness now',
      next: 'Awareness recorded',
      cited: 'Signs cited',
      outcome: 'Outcome',
      corrected: 'Corrected',
      kept: 'Kept',
    },
    decided:
      'A decision already rests on this awareness. Decisions stand as recorded; only a Compliance Owner can change awareness now.',
    readOnly:
      'You can see these signs, but only a Compliance Owner, or someone who can edit this issue before any decision, can record awareness.',
    laterNeedsOwner:
      'Only a Compliance Owner can record awareness later than the ticket was raised.',
    outOfRange: 'Choose a time between the earliest allowed and the latest allowed.',
    range: (from: string, to: string) => `Between ${from} and ${to}.`,
    done: {
      corrected: 'Awareness corrected. Every clock that runs from awareness is updated.',
      kept: 'Awareness kept. Your review is in the evidence.',
    },
  },
  source: {
    incident: 'Incident',
    linked_issue: 'Linked issues',
    comment: 'Comments',
    alert: 'JSM alerts',
    confluence: 'Confluence',
    pull_request: 'Pull requests',
    deployment: 'Deployments',
  } satisfies Record<SignalSource, string>,
  kind: {
    'incident.created': 'Ticket raised',
    'issue.linked_created': 'Linked issue raised',
    'stated.time': 'Time written by a person',
    'alert.created': 'Alert opened',
    'alert.acknowledged': 'Alert acknowledged',
    'page.created': 'Page created',
    'pr.opened': 'Pull request opened',
    'deployment.started': 'Deployment',
  } satisfies Record<SignalKind, string>,
} as const;
