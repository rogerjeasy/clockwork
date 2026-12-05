import type { DrillResult } from './contracts/v1/drills';

// How Drill Mode words a drill's outcome (F10): one catalogue for the Drills
// page, the report's PDF and its JSON, so they never describe a drill differently.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** A span of virtual time in words: `45 min`, `3 h 05 min`, `2 d 4 h`. */
export function drillSpan(ms: number): string {
  if (ms < HOUR) return `${String(Math.round(ms / MINUTE))} min`;
  if (ms < 2 * DAY) {
    const minutes = String(Math.floor((ms % HOUR) / MINUTE)).padStart(2, '0');
    return `${String(Math.floor(ms / HOUR))} h ${minutes} min`;
  }
  return `${String(Math.floor(ms / DAY))} d ${String(Math.floor((ms % DAY) / HOUR))} h`;
}

export const DRILL_COPY = {
  marker: 'DRILL',
  result: {
    met: 'Met',
    late: 'Filed late',
    missed: 'Missed',
    open: 'Still open',
    not_required: 'Not required',
  } satisfies Record<DrillResult, string>,
  endReason: {
    ended: 'Ended by a person',
    completed: 'Every obligation was closed',
    time_limit: 'The time limit was reached',
  },
  compression: (n: number) => `${String(n)}× real time`,
  notReached: 'Not reached',
  report: {
    title: (issueKey: string) => `DRILL report · ${issueKey}`,
    scenario: 'Scenario',
    incident: 'Incident',
    clocks: 'Clocks ran at',
    startedBy: 'Started by',
    started: 'Started',
    ended: 'Ended',
    why: 'Why it ended',
    virtualNote: 'Every time below is on the drill’s virtual timeline.',
    pace: 'Pace',
    timeToClassify: 'Time to classify',
    timeToFirstNotice: 'Time to first notice',
    approvals: 'Approval latency',
    approvalsValue: (count: number, average: string, longest: string) =>
      `${String(count)} ${count === 1 ? 'approval' : 'approvals'}, ${average} on average, ${longest} at most`,
    noApprovals: 'No approvals given',
    obligations: 'Obligations against their virtual deadlines',
    obligationLine: (result: string, due: string | null, filed: string | null) =>
      [result, due ? `due ${due}` : 'no deadline', filed ? `filed ${filed}` : null]
        .filter((part) => part !== null)
        .join(' · '),
    escalations: 'Escalations fired',
    escalationLine: (title: string, threshold: number, at: string) =>
      threshold >= 1
        ? `${at} · ${title}: deadline reached`
        : `${at} · ${title}: ${String(Math.round(threshold * 100))} % of the time used`,
    none: 'None.',
    footer: 'A Clockwork drill: a tabletop exercise. Nothing in it was owed or sent.',
  },
} as const;
