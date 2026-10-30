import { ROLE_LABELS } from '@clockwork/shared';
import { formatDual, toEpochMs } from '@clockwork/shared/time';
import type { Escalation } from '../../domain/escalation/escalations';
import type { ObligationView } from '../../domain/obligations/view';
import type { CommentBody, CommentSegment } from '../../ports/comments';

/** An escalation the tick recorded, with the account it chases. */
export interface Chase {
  readonly escalation: Escalation;
  readonly mention: string | null;
}

const COPY = {
  overdue: (at: string) => `overdue since ${at}`,
  due: (at: string, remaining: string) => `due ${at}, in ${remaining}`,
  elapsed: (percent: number) => `${String(percent)}% of the time has passed`,
  owner: (role: string) => ` Owner: ${role}`,
  footer: 'The Clockwork panel on this incident has the full board.',
  underAMinute: 'under a minute',
} as const;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * Who an escalation chases: the owner named on the obligation, else whoever
 * made the decision it rests on, else the incident's assignee. Null leaves the
 * role in the text and relies on the incident's watchers.
 */
export function mentionFor(obligation: ObligationView, assignee: string | null): string | null {
  return obligation.ownerAccount ?? obligation.decision?.decidedBy ?? assignee;
}

/** Time left in words, at the precision a comment read minutes later can bear. */
export function formatRemaining(ms: number): string {
  if (ms < MINUTE) return COPY.underAMinute;
  if (ms < HOUR) return `${String(Math.floor(ms / MINUTE))} min`;
  if (ms < 2 * DAY) {
    const minutes = String(Math.floor((ms % HOUR) / MINUTE)).padStart(2, '0');
    return `${String(Math.floor(ms / HOUR))} h ${minutes} min`;
  }
  return `${String(Math.floor(ms / DAY))} d ${String(Math.floor((ms % DAY) / HOUR))} h`;
}

function counterpartOf(obligation: ObligationView): { to: string; zone: string } {
  const { counterpart } = obligation;
  switch (counterpart.kind) {
    case 'regulator':
      return { to: ` to ${counterpart.shortName}`, zone: counterpart.zone };
    case 'party':
      return { to: ` to ${counterpart.name}`, zone: 'UTC' };
    case 'missing_regulator':
      return { to: '', zone: 'UTC' };
  }
}

function paragraph({ escalation, mention }: Chase, now: string): CommentSegment[] {
  const { obligation, window, threshold } = escalation;
  const { to, zone } = counterpartOf(obligation);
  const at = formatDual(window.dueAt, zone);
  const status =
    threshold >= 1
      ? COPY.overdue(at)
      : `${COPY.due(at, formatRemaining(toEpochMs(window.dueAt) - toEpochMs(now)))}. ${COPY.elapsed(Math.round(threshold * 100))}`;
  const role = obligation.ownerRole === null ? null : ROLE_LABELS[obligation.ownerRole];
  const owner =
    role === null
      ? mention === null
        ? ''
        : COPY.owner('')
      : COPY.owner(mention ? `${role}, ` : role);
  const segments: CommentSegment[] = [
    {
      kind: 'text',
      text: `⏱ ${obligation.regime.shortName} · ${obligation.label}${to}: ${status}.${owner}`,
    },
  ];
  if (mention !== null) segments.push({ kind: 'mention', accountId: mention });
  return segments;
}

/**
 * The internal comment for one tick on one incident: a paragraph per chased
 * obligation (DESIGN.md §6, "Escalation messages"), then a pointer to the panel.
 */
export function escalationComment(chases: readonly Chase[], now: string): CommentBody {
  return [...chases.map((chase) => paragraph(chase, now)), [{ kind: 'text', text: COPY.footer }]];
}
