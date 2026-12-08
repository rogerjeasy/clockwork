import { ROLE_LABELS, type Role } from '@clockwork/shared';
import type { EntityProfile } from '@clockwork/shared/rules';
import { formatDual, toEpochMs } from '@clockwork/shared/time';
import type { Escalation } from '../../domain/escalation/escalations';
import type { ObligationView } from '../../domain/obligations/view';
import type { CommentBody, CommentSegment } from '../../ports/comments';

/** An escalation the tick recorded, with the account it chases. */
export interface Chase {
  readonly escalation: Escalation;
  readonly mention: string | null;
  /**
   * Where the notice's approval stands (F6.2 R7): its latest saved version and
   * the roles still to approve it. Absent when its rule asks for no approval.
   */
  readonly notice?: { readonly version: number | null; readonly missing: readonly Role[] };
}

const COPY = {
  overdue: (at: string) => `overdue since ${at}`,
  due: (at: string, remaining: string) => `due ${at}, in ${remaining}`,
  decisionNeeded: (at: string, remaining: string) =>
    `a decision is needed. If notifiable, it is due ${at}, in ${remaining}`,
  overdueUndecided: (at: string) =>
    `overdue since ${at} if notifiable, and the decision is still needed`,
  elapsed: (percent: number) => `${String(percent)}% of the time has passed`,
  owner: (role: string) => ` Owner: ${role}`,
  entity: (name: string) => ` (${name})`,
  drillTime: (at: string) => `${at}, drill time`,
  notice: {
    notDrafted: ' Notice: not drafted yet.',
    approved: (version: number) => ` Notice: version ${String(version)}, approved.`,
    awaiting: (version: number, roles: string) =>
      ` Notice: version ${String(version)}, awaiting approval by ${roles}.`,
  },
  footer: 'The Clockwork panel on this incident has the full board.',
  drill:
    'DRILL: this incident is a Clockwork tabletop exercise. Nothing is owed to anyone. Times are on the drill’s virtual clock.',
  underAMinute: 'under a minute',
} as const;

/** What every comment Clockwork posts on a drill says first, and how every one ends (ADR-46 reuses both). */
export const { drill: DRILL_NOTICE, footer: PANEL_POINTER } = COPY;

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

/**
 * Whom the obligation is owed to, and the zone its deadline reads in: the
 * regulator's, else the entity's. A hand-added deadline belongs to no entity,
 * so it reads in the first entity's zone, as the profile's home.
 */
function counterpartOf(
  obligation: ObligationView,
  profile: EntityProfile,
): { to: string; zone: string; entity: string } {
  const { counterpart } = obligation;
  const entity =
    profile.entities.find((candidate) => candidate.id === obligation.entityId) ??
    profile.entities[0];
  const zone = entity?.zone ?? 'UTC';
  // Two entities can owe the same regulator the same notice; naming the
  // entity keeps the two lines from reading as a duplicate.
  const named =
    profile.entities.length > 1 && obligation.entityId !== null && entity
      ? COPY.entity(entity.name)
      : '';
  switch (counterpart.kind) {
    case 'regulator':
      return { to: ` to ${counterpart.shortName}`, zone: counterpart.zone, entity: named };
    case 'party':
      return { to: ` to ${counterpart.name}`, zone, entity: named };
    case 'missing_regulator':
      return { to: '', zone, entity: named };
  }
}

function statusOf({ obligation, window, threshold }: Escalation, at: string, now: string): string {
  const remaining = formatRemaining(toEpochMs(window.dueAt) - toEpochMs(now));
  if (obligation.awaitingDecision) {
    return threshold >= 1 ? COPY.overdueUndecided(at) : COPY.decisionNeeded(at, remaining);
  }
  return threshold >= 1
    ? COPY.overdue(at)
    : `${COPY.due(at, remaining)}. ${COPY.elapsed(Math.round(threshold * 100))}`;
}

/** The notice's approval status in words; draft text itself never reaches a comment (ADR-7). */
function noticeText(notice: NonNullable<Chase['notice']>): string {
  if (notice.version === null) return COPY.notice.notDrafted;
  if (notice.missing.length === 0) return COPY.notice.approved(notice.version);
  const roles = notice.missing.map((role) => ROLE_LABELS[role]).join(' and ');
  return COPY.notice.awaiting(notice.version, roles);
}

function paragraph(
  { escalation, mention, notice }: Chase,
  now: string,
  profile: EntityProfile,
  drill: boolean,
): CommentSegment[] {
  const { obligation, window } = escalation;
  const { to, zone, entity } = counterpartOf(obligation, profile);
  const due = formatDual(window.dueAt, zone);
  // A drill's deadlines sit on its virtual clock; printed bare they read as real dates.
  const status = statusOf(escalation, drill ? COPY.drillTime(due) : due, now);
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
      text: `⏱ ${obligation.regime.shortName} · ${obligation.label}${entity}${to}: ${status}.${owner}`,
    },
  ];
  if (mention !== null) segments.push({ kind: 'mention', accountId: mention });
  // The owner part ends without a full stop (a mention may follow it), so the
  // notice part supplies one.
  if (notice)
    segments.push({ kind: 'text', text: `${owner === '' ? '' : '.'}${noticeText(notice)}` });
  return segments;
}

/**
 * The internal comment for one tick on one incident: a paragraph per chased
 * obligation (DESIGN.md §6, "Escalation messages"), then a pointer to the panel.
 */
export function escalationComment(
  chases: readonly Chase[],
  now: string,
  profile: EntityProfile,
  options: { readonly drill?: boolean } = {},
): CommentBody {
  const marker: CommentSegment[] = [{ kind: 'text', text: COPY.drill }];
  return [
    // A drill's comments say so first, so nobody mistakes them for a real deadline (F10).
    ...(options.drill === true ? [marker] : []),
    ...chases.map((chase) => paragraph(chase, now, profile, options.drill === true)),
    [{ kind: 'text', text: COPY.footer }],
  ];
}
