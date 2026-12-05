import type {
  ObligationState,
  Role,
  WallIncident,
  WallObligation,
  WallView,
} from '@clockwork/shared';
import {
  approvalNeeds,
  boardOrder,
  liveState,
  virtualEpochMs,
  type Timing,
} from '@clockwork/shared/clock';

interface RowBase {
  /** Unique across the wall: the incident and the obligation, or the incident's decision. */
  readonly id: string;
  readonly incident: WallIncident;
  /** Re-derived at `now`, as the panel does, so rows turn amber and red on their own. */
  readonly state: ObligationState;
  readonly timing: Timing | null;
  readonly startedAt: string | null;
  readonly dueAt: string | null;
}

/** One decided obligation. */
export interface ObligationRow extends RowBase {
  readonly kind: 'obligation';
  readonly obligation: WallObligation;
}

/** An incident's undecided obligations as one row (F4.4 D3). */
export interface DecisionRow extends RowBase {
  readonly kind: 'decision';
  /** Short names of the regimes awaiting a decision, in alphabetical order. */
  readonly regimes: readonly string[];
  readonly regimeIds: readonly string[];
}

export type WallRow = ObligationRow | DecisionRow;

export type WallViewId = 'attention' | 'due24h' | 'undecided' | 'approval' | 'all';
export const VIEW_IDS: readonly WallViewId[] = [
  'attention',
  'due24h',
  'undecided',
  'approval',
  'all',
];

/**
 * A notice saved and still missing an approval its rule requires (F6.2 R6):
 * the version and the roles; null when approved, unsaved or needing none.
 */
export function awaitingApproval(
  obligation: WallObligation,
): { readonly version: number; readonly roles: readonly Role[] } | null {
  const needs = approvalNeeds(obligation);
  const version = needs?.version ?? null;
  if (!needs || version === null || needs.missing.length === 0) return null;
  return { version, roles: needs.missing };
}

const ATTENTION: ReadonlySet<ObligationState> = new Set([
  'overdue',
  'due_soon',
  'needs_decision',
  'target_passed',
]);
const DAY_MS = 24 * 60 * 60_000;
const byDue = (a: { dueAt: string | null }, b: { dueAt: string | null }) =>
  (a.dueAt === null ? Infinity : Date.parse(a.dueAt)) -
  (b.dueAt === null ? Infinity : Date.parse(b.dueAt));

function decisionRow(
  incident: WallIncident,
  undecided: readonly (WallObligation & { live: ReturnType<typeof liveState> })[],
): DecisionRow {
  // The most urgent provisional deadline speaks for the row: a missed one if any
  // was missed (if notifiable, it is already late), else the soonest still running.
  const timed = undecided.filter((o) => o.dueAt !== null).toSorted(byDue);
  const missed = timed.find((o) => o.live.state === 'overdue');
  const lead = missed ?? timed[0];
  const regimes = new Map(undecided.map((o) => [o.regime.id, o.regime.shortName]));
  return {
    kind: 'decision',
    id: `${incident.issueKey}|decision`,
    incident,
    state: missed ? 'overdue' : 'needs_decision',
    timing: lead?.live.timing ?? null,
    startedAt: lead?.startedAt ?? null,
    dueAt: lead?.dueAt ?? null,
    regimes: [...regimes.values()].toSorted(),
    regimeIds: [...regimes.keys()].toSorted(),
  };
}

/**
 * The time an incident's clocks read at `now` (epoch ms): a drill's virtual
 * time, or the real time for a real incident (ADR-39).
 */
export function incidentClock(incident: WallIncident, now: number): number {
  return incident.drill ? virtualEpochMs(incident.drill, now) : now;
}

const isoAt = (incident: WallIncident, now: number) =>
  new Date(incidentClock(incident, now)).toISOString();

/** One obligation as a row of its own, its state re-derived at `nowIso`. */
function obligationRow(
  incident: WallIncident,
  obligation: WallObligation,
  nowIso: string,
): ObligationRow {
  const { state, timing } = liveState(obligation, nowIso);
  return {
    kind: 'obligation',
    id: `${incident.issueKey}|${obligation.key}`,
    incident,
    obligation,
    state,
    timing,
    startedAt: obligation.startedAt,
    dueAt: obligation.dueAt,
  };
}

const inBoardOrder = (rows: readonly WallRow[]) =>
  rows.toSorted((a, b) =>
    boardOrder(
      { key: a.id, state: a.state, dueAt: a.dueAt },
      { key: b.id, state: b.state, dueAt: b.dueAt },
    ),
  );

/** Every open obligation across incidents at `now` (epoch ms), in board order (DESIGN.md S2). */
export function wallRows(view: WallView, now: number): WallRow[] {
  return inBoardOrder(
    view.incidents.flatMap((incident): WallRow[] => {
      const nowIso = isoAt(incident, now);
      const undecided = incident.obligations
        .filter((o) => o.awaitingDecision)
        .map((o) => ({ ...o, live: liveState(o, nowIso) }));
      const decided = incident.obligations
        .filter((o) => !o.awaitingDecision)
        .map((o) => obligationRow(incident, o, nowIso));
      return undecided.length > 0 ? [decisionRow(incident, undecided), ...decided] : decided;
    }),
  );
}

/**
 * The _Awaiting approval_ view (F6.2 R6): one row per open obligation whose
 * saved notice still lacks an approval, decided or not, since a notice is
 * often drafted and put to its approvers while the decision is being made.
 */
export function approvalRows(view: WallView, now: number): WallRow[] {
  return inBoardOrder(
    view.incidents.flatMap((incident) =>
      incident.obligations
        .filter((o) => awaitingApproval(o) !== null)
        .map((o) => obligationRow(incident, o, isoAt(incident, now))),
    ),
  );
}

/** Whether a row belongs in a saved view (F4.4 D2). */
export function inView(row: WallRow, view: WallViewId, now: number): boolean {
  switch (view) {
    case 'attention':
      // A decision with no provisional clock running (SEC before its determination)
      // waits under Awaiting decision instead of shouting here.
      return ATTENTION.has(row.state) && (row.kind === 'obligation' || row.dueAt !== null);
    case 'due24h': {
      if (row.dueAt === null || row.state === 'overdue') return false;
      const left = Date.parse(row.dueAt) - incidentClock(row.incident, now);
      return left > 0 && left <= DAY_MS;
    }
    case 'undecided':
      return row.kind === 'decision';
    case 'approval':
      return row.kind === 'obligation' && awaitingApproval(row.obligation) !== null;
    case 'all':
      return true;
  }
}

/** How many rows each view holds; the approval view counts its own rows (`approvalRows`). */
export function countViews(
  rows: readonly WallRow[],
  now: number,
  approvals: readonly WallRow[],
): Record<WallViewId, number> {
  const count = (view: WallViewId) => rows.filter((row) => inView(row, view, now)).length;
  return {
    attention: count('attention'),
    due24h: count('due24h'),
    undecided: count('undecided'),
    approval: approvals.length,
    all: rows.length,
  };
}

export interface WallFilter {
  readonly regimeId: string | null;
  readonly projectKey: string | null;
  /** An account id: keep what it owns or decided. */
  readonly mine: string | null;
  /** True for drills only; real incidents otherwise, so a drill never mixes with them (F10). */
  readonly drills: boolean;
}

export function filterRows(rows: readonly WallRow[], filter: WallFilter): WallRow[] {
  return rows.filter((row) => {
    if ((row.incident.drill !== undefined) !== filter.drills) return false;
    if (filter.projectKey !== null && row.incident.project.key !== filter.projectKey) return false;
    if (filter.regimeId !== null) {
      const regimes = row.kind === 'decision' ? row.regimeIds : [row.obligation.regime.id];
      if (!regimes.includes(filter.regimeId)) return false;
    }
    if (filter.mine !== null) {
      // A decision row has neither owner nor decider yet.
      if (row.kind === 'decision') return false;
      const { ownerAccount, decision } = row.obligation;
      return ownerAccount === filter.mine || decision?.decidedBy === filter.mine;
    }
    return true;
  });
}

/** One incident on the project page (DESIGN.md S9). */
export interface IncidentSummary {
  readonly incident: WallIncident;
  readonly rows: readonly WallRow[];
  /** Every decision, negative ones included, in regime order. */
  readonly decided: readonly {
    readonly regime: string;
    readonly outcome: string;
    readonly entityIds: readonly string[];
  }[];
  /** Decided obligations still open; undecided ones are the decision row's. */
  readonly open: number;
  /** The soonest deadline still counting, or a missed one. */
  readonly next: WallRow | null;
  readonly worst: ObligationState;
}

/** Rows grouped per incident, most urgent incident first. Takes rows in board order. */
export function incidentSummaries(rows: readonly WallRow[]): IncidentSummary[] {
  const groups = new Map<string, WallRow[]>();
  for (const row of rows) {
    const list = groups.get(row.incident.issueKey) ?? [];
    list.push(row);
    groups.set(row.incident.issueKey, list);
  }
  // Rows arrive in board order, so each group's first row is its most urgent.
  return [...groups.values()].flatMap(([first, ...rest]): IncidentSummary[] => {
    if (!first) return [];
    const all = [first, ...rest];
    return [
      {
        incident: first.incident,
        rows: all,
        decided: first.incident.decisions
          .map((d) => ({
            regime: d.regimeShortName,
            outcome: d.outcomeLabel,
            entityIds: d.entityIds,
          }))
          .toSorted((a, b) => a.regime.localeCompare(b.regime)),
        open: all.filter((row) => row.kind === 'obligation').length,
        next:
          all.filter((row) => row.timing !== null && row.dueAt !== null).toSorted(byDue)[0] ?? null,
        worst: first.state,
      },
    ];
  });
}
