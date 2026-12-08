import type { Board, BoardObligation, ObligationState, Role, SignalKind } from '@clockwork/shared';
import { formatDual, toEpochMs } from '@clockwork/shared/time';
import { allows, rolesAdmitted } from '../access/policy';
import { canonicalJson } from '../evidence/chain';
import type { RecordChange } from '../evidence/changes';
import { openObligations } from '../obligations/open';
import { counterpartName } from '../obligations/view';

// The regulatory brief (ADR-46): what an incident owes, as the board shows it
// now, for an internal comment that the agent or an automation rule posts. It
// carries the board's facts only: no incident description, no comment text and
// no draft text, because a comment outlives the reader's view of all three.

/** The next step and who takes it, worked out as the agent works it out. */
export interface BriefNext {
  readonly action: string;
  readonly owner: string;
  /** Where in Jira to do it, when the step has a place. */
  readonly where: string | null;
}

/** What the awareness review found: only where and when, never a sign's words. */
export interface BriefAwareness {
  readonly verdict: 'consistent' | 'earlier_sign' | 'reviewed' | 'drill';
  readonly awarenessAt: string;
  readonly earliest: { readonly kind: SignalKind; readonly at: string } | null;
}

export interface BriefObligation {
  readonly regime: string;
  readonly notice: string;
  readonly counterpart: string;
  /** Null for an obligation that belongs to no entity, such as a hand-added one. */
  readonly entity: string | null;
  /** Written in the regulator's zone, else the entity's, with UTC beside it. */
  readonly due: string | null;
  readonly state: ObligationState;
  /** The Compliance Owner's when the rule names no owner, as the agent says (F8). */
  readonly ownerRole: Role;
  readonly ownerName: string | null;
}

export interface BriefDecision {
  readonly regime: string;
  readonly entities: readonly string[];
  /** The roles the server lets record it. */
  readonly deciders: readonly Role[];
}

export interface IncidentBrief {
  readonly issueKey: string;
  /** A drill's times run on its virtual clock and every line says DRILL (ADR-39). */
  readonly drill: boolean;
  /** When the board was evaluated: the only part that may change without the facts changing. */
  readonly asOf: string;
  readonly open: number;
  readonly firstDue: string | null;
  readonly obligations: readonly BriefObligation[];
  readonly decisions: readonly BriefDecision[];
  /** The earliest sign of awareness, when it is earlier than the awareness the clocks count from. */
  readonly earlierSign: {
    readonly kind: SignalKind;
    readonly at: string;
    readonly awarenessAt: string;
  } | null;
  readonly next: BriefNext;
}

export interface BriefInput {
  readonly board: Board;
  readonly next: BriefNext;
  readonly awareness?: BriefAwareness | null | undefined;
  /** The profile's home zone: an obligation that is not owed to a regulator reads in it. */
  readonly zone: string;
}

const zoneOf = (o: BoardObligation, home: string) =>
  o.counterpart.kind === 'regulator' ? o.counterpart.zone : home;

function earlierSign(awareness: BriefAwareness | null | undefined, zone: string) {
  const earliest = awareness?.verdict === 'earlier_sign' ? awareness.earliest : null;
  if (!awareness || !earliest) return null;
  if (toEpochMs(earliest.at) >= toEpochMs(awareness.awarenessAt)) return null;
  return {
    kind: earliest.kind,
    at: formatDual(earliest.at, zone),
    awarenessAt: formatDual(awareness.awarenessAt, zone),
  };
}

/**
 * The brief of one incident, from its board as the caller sees it. The same
 * board gives the same brief, apart from `asOf`, so `briefContent` tells
 * whether a brief says anything new.
 */
export function incidentBrief({ board, next, awareness, zone }: BriefInput): IncidentBrief {
  const open = openObligations(board.obligations);
  const entity = (id: string) => board.entities.find((e) => e.id === id)?.name ?? id;
  const person = (id: string | null) =>
    board.people.find((p) => p.accountId === id)?.displayName ?? null;
  const [first] = open
    .flatMap((o) => (o.dueAt === null ? [] : [{ o, at: o.dueAt }]))
    .toSorted((a, b) => toEpochMs(a.at) - toEpochMs(b.at));
  return {
    issueKey: board.issueKey,
    drill: board.drill !== undefined,
    asOf: formatDual(board.generatedAt, zone),
    open: open.length,
    firstDue: first ? formatDual(first.at, zoneOf(first.o, zone)) : null,
    obligations: open.map((o) => ({
      regime: o.regime.shortName,
      notice: o.label,
      counterpart: counterpartName(o),
      entity: o.entityId === null ? null : entity(o.entityId),
      due: o.dueAt === null ? null : formatDual(o.dueAt, zoneOf(o, zone)),
      state: o.state,
      ownerRole: o.ownerRole ?? 'compliance',
      ownerName: person(o.ownerAccount),
    })),
    decisions: board.decisionsNeeded.map((d) => ({
      regime: d.regimeShortName,
      entities: d.entityIds.map(entity),
      deciders: rolesAdmitted((facts) => allows('decision.record', facts, d.decisionKind)),
    })),
    earlierSign: earlierSign(awareness, zone),
    next,
  };
}

/** Who asked for a brief: the Rovo agent, or a Jira Automation rule (ADR-46). */
export type BriefSource = 'agent' | 'automation';

/** A brief posted as an internal comment: evidence of what the team was told, never a record. */
export interface BriefPosted {
  readonly id: string;
  /** Hash of `briefContent`: the next brief with the same hash says nothing new. */
  readonly contentHash: string;
  /** Null when Jira's answer did not give the comment's id. */
  readonly commentId: string | null;
  readonly source: BriefSource;
  readonly by: string;
  readonly at: string;
}

/** The latest brief recorded on an incident, or null before the first. */
export function lastBriefOf(changes: readonly RecordChange[]): BriefPosted | null {
  return changes.findLast((c) => c.kind === 'brief_posted')?.brief ?? null;
}

/** The brief's content without the time it was made: equal content, equal text. */
export function briefContent(brief: IncidentBrief): string {
  return canonicalJson({ ...brief, asOf: null });
}
