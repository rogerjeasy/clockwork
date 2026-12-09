import type { AwarenessView, Board, ObligationState } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import { STATE_PRESENTATION } from '@clockwork/ui-shared';
import { PANEL_COPY, TIMELINE_COPY } from '../../copy';
import { titleOf } from './format';
import type { Row } from './model';

const HOUR = 3_600_000;
/** The timeline's resolution: each bar starts and ends on one of 49 grid lines. */
export const COLUMNS = 48;
// Beyond a month the near deadlines, the ones that need someone now, would
// shrink to slivers; later ones are pinned at the end instead (spec D6).
const CAP_MS = 30 * 24 * HOUR;
// Past the cap, the range keeps now three quarters of the way along, so what is
// overdue and what falls due next both stay in view; older ones pin at the start.
const BEFORE_NOW_MS = CAP_MS * 0.75;
// A range that has just begun still needs a width to draw against.
const MIN_RANGE_MS = HOUR;
// Two columns keep the narrowest bar a 24 px target at the `md` width (WCAG 2.2 AA).
const MIN_SPAN = 2;

/** What the awareness review says an earlier awareness would do: per obligation, its new due time. */
export interface TimelineGhosts {
  /** The earliest credible sign, where the awareness-anchored clocks would start. */
  readonly at: string;
  readonly dueAt: ReadonlyMap<string, string>;
}

export interface GhostBar {
  readonly from: number;
  readonly to: number;
  readonly later: boolean;
  readonly earlier: boolean;
  readonly dueAt: string;
}

export interface Bar {
  readonly key: string;
  /** `DORA · Initial notification`. */
  readonly label: string;
  readonly state: ObligationState;
  readonly dueAt: string;
  /** Grid lines, 0 to 48. */
  readonly from: number;
  readonly to: number;
  /** Due after the range's end, so pinned there. */
  readonly later: boolean;
  /** Due before the range's start, so pinned there. */
  readonly earlier: boolean;
  readonly ghost: GhostBar | null;
  readonly accessibleName: string;
}

export interface Lane {
  readonly entityId: string | null;
  /** Null for obligations tied to no entity (manual ones). */
  readonly entityName: string | null;
  readonly bars: readonly Bar[];
}

export type MarkerKind = 'sign' | 'awareness' | 'decision' | 'now';

export interface Marker {
  readonly kind: MarkerKind;
  readonly column: number;
  readonly at: string;
}

export interface TimelineModel {
  readonly start: number;
  readonly end: number;
  readonly startAt: string;
  /** The range starts after the earliest anchor, so it says where it starts. */
  readonly startClipped: boolean;
  readonly endAt: string;
  readonly columns: typeof COLUMNS;
  readonly lanes: readonly Lane[];
  readonly markers: readonly Marker[];
}

export interface TimelineInput {
  /** Rows by entity, as the list groups them (`byEntity`). */
  readonly groups: readonly { id: string | null; name: string | null; rows: readonly Row[] }[];
  readonly awarenessAt: string;
  readonly decidedAt: string | null;
  readonly now: number;
  readonly ghosts: TimelineGhosts | null;
  readonly zone: string;
}

type Dated = Row & { readonly obligation: { readonly dueAt: string } };

const isDated = (row: Row): row is Dated => row.obligation.dueAt !== null;
const clamp = (value: number) => Math.min(COLUMNS, Math.max(0, value));
const anchorOf = (row: Row, awarenessAt: string) => row.obligation.startedAt ?? awarenessAt;
const soonest = (bars: readonly Bar[]) =>
  bars[0] === undefined ? Number.POSITIVE_INFINITY : Date.parse(bars[0].dueAt);

/** Grid lines for an interval, at least two columns wide, pinned at the end when it runs past it. */
function span(fromMs: number, dueMs: number, column: (ms: number) => number) {
  const later = column(dueMs) > COLUMNS;
  const earlier = column(dueMs) < 0;
  const to = later ? COLUMNS : clamp(Math.ceil(column(dueMs)));
  const from = Math.min(clamp(Math.floor(column(fromMs))), to - MIN_SPAN);
  return { from: Math.max(0, from), to: Math.max(to, MIN_SPAN), later, earlier };
}

/**
 * The instants the range covers: from the earliest anchor to the latest
 * deadline, capped at 30 days, and always with now in view.
 */
function rangeOf(
  input: TimelineInput,
  dated: readonly Dated[],
): { start: number; end: number; clipped: boolean } {
  const first = Math.min(
    Date.parse(input.awarenessAt),
    ...(input.ghosts ? [Date.parse(input.ghosts.at)] : []),
    ...dated.map((row) => Date.parse(anchorOf(row, input.awarenessAt))),
  );
  const latest = Math.max(
    input.now,
    ...(input.decidedAt === null ? [] : [Date.parse(input.decidedAt)]),
    ...dated.map((row) => Date.parse(row.obligation.dueAt)),
  );
  const start = Math.max(first, input.now - BEFORE_NOW_MS);
  return {
    start,
    end: start + Math.min(CAP_MS, Math.max(MIN_RANGE_MS, latest - start)),
    clipped: start > first,
  };
}

function barOf(
  row: Dated,
  entityName: string | null,
  input: TimelineInput,
  column: (ms: number) => number,
): Bar {
  const { obligation, state } = row;
  const anchor = anchorOf(row, input.awarenessAt);
  const bar = span(Date.parse(anchor), Date.parse(obligation.dueAt), column);
  const ghostDue = input.ghosts?.dueAt.get(obligation.key);
  // A clock that runs from awareness would run from the earliest sign; one
  // that runs from a decision or a filing keeps its anchor.
  const ghostFrom = anchor === input.awarenessAt ? (input.ghosts?.at ?? anchor) : anchor;
  return {
    key: obligation.key,
    label: titleOf(obligation),
    state,
    dueAt: obligation.dueAt,
    ...bar,
    ghost:
      ghostDue === undefined
        ? null
        : { ...span(Date.parse(ghostFrom), Date.parse(ghostDue), column), dueAt: ghostDue },
    accessibleName: TIMELINE_COPY.bar({
      title: titleOf(obligation),
      entity: entityName ?? PANEL_COPY.entity.unassigned,
      due: formatDual(obligation.dueAt, input.zone),
      state: STATE_PRESENTATION[state].label,
      ifNotifiable: obligation.awaitingDecision,
      later: bar.later,
      earlier: bar.earlier,
    }),
  };
}

/**
 * The obligation timeline (spec D6): a lane per legal entity, a bar per
 * obligation from its anchor to its deadline on a 48-column grid, and the
 * awareness, first decision and now markers. Obligations with no due time
 * get no bar; the list below still shows them.
 */
export function timelineModel(input: TimelineInput): TimelineModel {
  const dated = input.groups.flatMap((group) => group.rows.filter(isDated));
  const { start, end, clipped } = rangeOf(input, dated);
  const column = (ms: number) => ((ms - start) / (end - start)) * COLUMNS;
  const marker = (kind: MarkerKind, at: string): Marker => ({
    kind,
    column: clamp(Math.round(column(Date.parse(at)))),
    at,
  });
  const nowAt = new Date(input.now).toISOString();
  return {
    start,
    end,
    startAt: new Date(start).toISOString(),
    startClipped: clipped,
    endAt: new Date(end).toISOString(),
    columns: COLUMNS,
    lanes: input.groups
      .map((group) => ({
        entityId: group.id,
        entityName: group.name,
        bars: group.rows
          .filter(isDated)
          .toSorted((a, b) => Date.parse(a.obligation.dueAt) - Date.parse(b.obligation.dueAt))
          .map((row) => barOf(row, group.name, input, column)),
      }))
      // The lane that needs someone first leads; lanes with no deadline yet close.
      .toSorted((a, b) => Math.sign(soonest(a.bars) - soonest(b.bars)) || 0),
    markers: [
      ...(input.ghosts ? [marker('sign', input.ghosts.at)] : []),
      marker('awareness', input.awarenessAt),
      ...(input.decidedAt === null ? [] : [marker('decision', input.decidedAt)]),
      marker('now', nowAt),
    ],
  };
}

/** The first decision recorded on the incident, the instant decision-anchored clocks start from. */
export function firstDecision(board: Board): string | null {
  const times = board.obligations.flatMap((obligation) =>
    obligation.decision ? [obligation.decision.decidedAt] : [],
  );
  return times.toSorted((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null;
}

/**
 * The ghost deadlines from the awareness review (F13): only when it found an
 * earlier credible sign that changes at least one deadline.
 */
export function ghostsFrom(view: AwarenessView | null): TimelineGhosts | null {
  if (view?.verdict !== 'earlier_sign' || view.earliest === null) return null;
  const dueAt = new Map(
    view.effects.flatMap((effect) =>
      effect.dueAfter === null ? [] : [[effect.obligationKey, effect.dueAfter] as const],
    ),
  );
  return dueAt.size === 0 ? null : { at: view.earliest.at, dueAt };
}
