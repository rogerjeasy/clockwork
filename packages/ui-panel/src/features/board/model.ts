import type { Board, BoardObligation, ObligationState } from '@clockwork/shared';
import { boardOrder, liveState, type Timing } from '@clockwork/shared/clock';

/** An obligation with its state re-derived at the current time. */
export interface Row {
  readonly obligation: BoardObligation;
  readonly state: ObligationState;
  readonly timing: Timing | null;
}

/** Every obligation at `now` (epoch ms), in board order (DESIGN.md S2). */
export function liveRows(board: Board, now: number): Row[] {
  const nowIso = new Date(now).toISOString();
  return board.obligations
    .map((obligation) => ({ obligation, ...liveState(obligation, nowIso) }))
    .toSorted((a, b) =>
      boardOrder(
        { key: a.obligation.key, state: a.state, dueAt: a.obligation.dueAt },
        { key: b.obligation.key, state: b.state, dueAt: b.obligation.dueAt },
      ),
    );
}

/** The soonest deadline still counting down, provisional ones included. */
export function nextDeadline(rows: readonly Row[]): Row | undefined {
  return rows
    .filter((row) => row.timing !== null && row.obligation.dueAt !== null)
    .toSorted(
      (a, b) => Date.parse(a.obligation.dueAt ?? '') - Date.parse(b.obligation.dueAt ?? ''),
    )[0];
}

const URGENCY: readonly ObligationState[] = [
  'overdue',
  'needs_decision',
  'due_soon',
  'running',
  'target_passed',
  'target',
  'paused',
  'not_started',
  'submitted',
];

/** At most three state counts for the summary strip, most urgent first. */
export function stateCounts(rows: readonly Row[]): { state: ObligationState; count: number }[] {
  return URGENCY.map((state) => ({
    state,
    count: rows.filter((row) => row.state === state).length,
  }))
    .filter((entry) => entry.count > 0)
    .slice(0, 3);
}

/** The most recent decision on the board, for "confirmed by" on the strip. */
export function latestDecision(board: Board) {
  const decided = board.obligations
    .flatMap((obligation) =>
      obligation.decision ? [{ obligation, decision: obligation.decision }] : [],
    )
    .toSorted((a, b) => Date.parse(b.decision.decidedAt) - Date.parse(a.decision.decidedAt))[0];
  if (!decided) return undefined;
  const person = board.people.find((p) => p.accountId === decided.decision.decidedBy);
  return {
    regimeShortName: decided.obligation.regime.shortName,
    outcomeLabel: decided.decision.outcomeLabel,
    decidedAt: decided.decision.decidedAt,
    decidedBy: person?.displayName ?? decided.decision.decidedBy,
  };
}

/** A clock counting down on a recorded decision, not a provisional backstop. */
export function isFirm(row: Row): boolean {
  return row.timing !== null && row.obligation.dueAt !== null && !row.obligation.awaitingDecision;
}

/** Rows grouped by legal entity, in board order; obligations with no entity come last. */
export function byEntity(
  board: Board,
  rows: readonly Row[],
): { id: string | null; name: string | null; rows: Row[] }[] {
  const groups = new Map<string | null, Row[]>();
  for (const row of rows) {
    const id = row.obligation.entityId;
    groups.set(id, [...(groups.get(id) ?? []), row]);
  }
  return [...groups.entries()]
    .map(([id, grouped]) => ({
      id,
      name: id === null ? null : (board.entities.find((e) => e.id === id)?.name ?? id),
      rows: grouped,
    }))
    .toSorted((a, b) => (a.id === null ? 1 : b.id === null ? -1 : 0));
}

/**
 * The firm clocks a change started: those counting down on `after` that were
 * not firm on `before`, soonest first.
 */
export function startedClocks(before: Board, after: Board, now: number): Row[] {
  const wasFirm = new Set(
    liveRows(before, now)
      .filter(isFirm)
      .map((row) => row.obligation.key),
  );
  return liveRows(after, now)
    .filter((row) => isFirm(row) && !wasFirm.has(row.obligation.key))
    .toSorted(
      (a, b) => Date.parse(a.obligation.dueAt ?? '') - Date.parse(b.obligation.dueAt ?? ''),
    );
}
