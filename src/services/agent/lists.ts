import type {
  Board,
  NextAction,
  ObligationState,
  ObligationsAnswer,
  WallIncident,
  WallObligation,
  WallView,
} from '@clockwork/shared';
import { boardOrder } from '@clockwork/shared/clock';
import type { Regime } from '@clockwork/shared/rules';
import type { ClockService } from '../clocks/clockService';
import type { WallService } from '../wall/wallService';
import { AGENT_COPY } from './copy';
import {
  agentObligation,
  boardNaming,
  entityName,
  entityNaming,
  obligationsNextAction,
  type Naming,
} from './obligations';
import { openObligations } from '../../domain/obligations/open';
import { namesOf, type Presenter } from './present';

// One answer stays small enough for a model to read whole (ARCHITECTURE.md §16:
// summaries only): the most urgent incidents, and their open obligations.
const MAX_INCIDENTS = 50;
const MAX_OBLIGATIONS = 200;

export interface ObligationLists {
  /** One incident's obligations, or the open ones across every incident the caller can see. */
  listObligations(
    accountId: string,
    issue: { readonly key: string; readonly summary?: string | undefined } | null,
  ): Promise<ObligationsAnswer>;
}

interface ListDeps {
  readonly clocks: Pick<ClockService, 'getBoard'>;
  readonly wall: WallService;
  readonly regimes: readonly Regime[];
}

const setUpProfile = {
  action: AGENT_COPY.next.setUpProfile,
  owner: AGENT_COPY.owner.admin,
  where: AGENT_COPY.where.profile,
};

interface Ranked {
  readonly incident: WallIncident;
  readonly obligation: WallObligation;
}

// What the cap may never cut while anything less urgent is listed.
const PRESSING: Readonly<Partial<Record<ObligationState, number>>> = { overdue: 0, due_soon: 1 };

/**
 * Real incidents before drills; then overdue and due-soon clocks, so the cap
 * never cuts them for something less urgent; then the board's own order.
 */
function byUrgency(a: Ranked, b: Ranked): number {
  const pressing = (r: Ranked) => PRESSING[r.obligation.state] ?? 2;
  return (
    Number(a.incident.drill !== undefined) - Number(b.incident.drill !== undefined) ||
    pressing(a) - pressing(b) ||
    boardOrder(a.obligation, b.obligation)
  );
}

/**
 * The open obligations one answer carries, most urgent first, grouped by
 * incident in the order of each one's most urgent obligation. An incident
 * the cap leaves nothing of is left out and counted, never listed empty.
 */
function capped(incidents: readonly WallIncident[]) {
  const ranked = incidents
    .flatMap((incident) =>
      openObligations(incident.obligations).map((obligation) => ({ incident, obligation })),
    )
    .toSorted(byUrgency);
  const groups = new Map<WallIncident, WallObligation[]>();
  for (const { incident, obligation } of ranked.slice(0, MAX_OBLIGATIONS)) {
    const group = groups.get(incident);
    if (group) group.push(obligation);
    else if (groups.size < MAX_INCIDENTS) groups.set(incident, [obligation]);
  }
  const kept = [...groups].map(([incident, open]) => ({
    incident,
    open: open.toSorted(boardOrder),
  }));
  const listed = kept.reduce((sum, group) => sum + group.open.length, 0);
  const withOpen = new Set(ranked.map((r) => r.incident)).size;
  return {
    kept,
    omitted: { incidents: withOpen - kept.length, obligations: ranked.length - listed },
  };
}

/**
 * The next step on one incident and who takes it, from its board: set up the
 * profile first, else the most urgent obligation's step. The agent's answers
 * and the regulatory brief (ADR-46) both end with it.
 */
export function incidentNextAction(
  p: Pick<Presenter, 'time'>,
  board: Board,
  regimes: readonly Regime[],
): NextAction {
  if (board.profile.status !== 'configured') return setUpProfile;
  const listed = board.obligations.filter((o) => o.state !== 'not_required');
  return obligationsNextAction(p, board.issueKey, listed, regimes, boardNaming(board));
}

function wallNaming(wall: WallView): Naming {
  return { person: namesOf(wall.people), entity: entityNaming(wall.entities) };
}

export function listObligations(
  deps: ListDeps,
  presenter: () => Promise<Presenter>,
): ObligationLists {
  /** Jira searches as the caller, so the wall holds only the incidents they may open (F4.4 D4). */
  async function across(): Promise<ObligationsAnswer> {
    const [p, wall] = await Promise.all([presenter(), deps.wall.get(null)]);
    const naming = wallNaming(wall);
    const { kept, omitted } = capped(wall.incidents);
    const incidents = kept.map(({ incident, open }) => {
      return {
        incident: p.incident({
          key: incident.issueKey,
          summary: incident.summary,
          drill: incident.drill !== undefined,
        }),
        decisionsNeeded: [
          ...new Set(open.filter((o) => o.awaitingDecision).map((o) => o.regime.shortName)),
        ],
        obligations: open.map((o) => agentObligation(p, incident.issueKey, o, naming)),
      };
    });
    const truncated = wall.truncated || omitted.obligations > 0;
    const [urgent] = kept;
    const next =
      wall.profile === 'missing'
        ? setUpProfile
        : obligationsNextAction(
            p,
            urgent?.incident.issueKey ?? '',
            urgent?.open ?? [],
            deps.regimes,
            naming,
          );
    const notes = [
      ...(wall.profile === 'missing' ? [AGENT_COPY.notes.noProfile] : []),
      ...(omitted.obligations > 0
        ? [AGENT_COPY.notes.truncated(incidents.length, MAX_OBLIGATIONS, omitted)]
        : []),
      ...(wall.truncated ? [AGENT_COPY.notes.wallTruncated] : []),
      ...(wall.degraded.includes('people') ? [AGENT_COPY.notes.peopleUnavailable] : []),
    ];
    return {
      ...p.base(next, notes),
      scope: 'all_incidents',
      profile: wall.profile,
      incidents,
      truncated,
      omitted,
    };
  }

  return {
    async listObligations(accountId, issue) {
      if (issue === null) return across();
      const [p, board] = await Promise.all([
        presenter(),
        deps.clocks.getBoard(issue.key, accountId),
      ]);
      const naming = boardNaming(board);
      const listed = board.obligations.filter((o) => o.state !== 'not_required');
      const ready = board.profile.status === 'configured';
      // The board carries the drill's mark from the incident's chain (ADR-39).
      const incident = p.incident({ ...issue, drill: board.drill !== undefined });
      const notes = [
        ...(ready ? [] : [AGENT_COPY.notes.noProfile]),
        ...(board.degraded.includes('people') ? [AGENT_COPY.notes.peopleUnavailable] : []),
        ...listed.flatMap((o) =>
          o.counterpart.kind === 'missing_regulator'
            ? [AGENT_COPY.notes.regulatorMissing(o.counterpart.regulator)]
            : [],
        ),
      ];
      const next = incidentNextAction(p, board, deps.regimes);
      return {
        ...p.base(next, [...new Set(notes)], incident.drill),
        scope: 'incident',
        profile: ready ? 'ready' : 'missing',
        incidents: [
          {
            incident,
            decisionsNeeded: board.decisionsNeeded.map(
              (d) => `${d.regimeShortName} (${d.entityIds.map(entityName(board)).join(', ')})`,
            ),
            obligations: listed.map((o) => agentObligation(p, issue.key, o, naming)),
          },
        ],
        truncated: false,
        omitted: { incidents: 0, obligations: 0 },
      };
    },
  };
}
