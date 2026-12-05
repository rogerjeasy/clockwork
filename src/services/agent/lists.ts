import type { ObligationsAnswer, WallIncident, WallView } from '@clockwork/shared';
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
  openObligations,
  type Naming,
} from './obligations';
import { namesOf, type Presenter } from './present';

// One answer stays small enough for a model to read whole (ARCHITECTURE.md §16:
// summaries only): the most urgent incidents, and their open obligations.
const MAX_INCIDENTS = 50;
const MAX_OBLIGATIONS = 200;

export interface ObligationLists {
  /** One incident's obligations, or the open ones across every incident the caller can see. */
  listObligations(
    accountId: string,
    issue: {
      readonly key: string;
      readonly summary?: string | undefined;
      readonly labels?: readonly string[] | undefined;
    } | null,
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

/** Real incidents before drills, then by the most urgent open obligation, as the board orders. */
function byUrgency(a: WallIncident, b: WallIncident): number {
  const [first] = openObligations(a.obligations);
  const [second] = openObligations(b.obligations);
  const drill = Number(a.drill === true) - Number(b.drill === true);
  if (drill !== 0 || !first || !second) return drill;
  return boardOrder(first, second);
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
    const ranked = wall.incidents.toSorted(byUrgency);
    let budget = MAX_OBLIGATIONS;
    const incidents = ranked.slice(0, MAX_INCIDENTS).map((incident) => {
      const open = openObligations(incident.obligations).slice(0, Math.max(budget, 0));
      budget -= open.length;
      return {
        incident: p.incident({
          key: incident.issueKey,
          summary: incident.summary,
          drill: incident.drill,
        }),
        decisionsNeeded: [
          ...new Set(open.filter((o) => o.awaitingDecision).map((o) => o.regime.shortName)),
        ],
        obligations: open.map((o) => agentObligation(p, incident.issueKey, o, naming)),
      };
    });
    const truncated = wall.truncated || ranked.length > MAX_INCIDENTS || budget < 0;
    const [urgent] = ranked;
    const next =
      wall.profile === 'missing'
        ? setUpProfile
        : obligationsNextAction(
            p,
            urgent?.issueKey ?? '',
            urgent?.obligations ?? [],
            deps.regimes,
            naming,
          );
    const notes = [
      ...(wall.profile === 'missing' ? [AGENT_COPY.notes.noProfile] : []),
      ...(truncated ? [AGENT_COPY.notes.truncated(incidents.length)] : []),
      ...(wall.degraded.includes('people') ? [AGENT_COPY.notes.peopleUnavailable] : []),
    ];
    return {
      ...p.base(next, notes),
      scope: 'all_incidents',
      profile: wall.profile,
      incidents,
      truncated,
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
      const incident = p.incident(issue);
      const notes = [
        ...(ready ? [] : [AGENT_COPY.notes.noProfile]),
        ...(board.degraded.includes('people') ? [AGENT_COPY.notes.peopleUnavailable] : []),
        ...listed.flatMap((o) =>
          o.counterpart.kind === 'missing_regulator'
            ? [AGENT_COPY.notes.regulatorMissing(o.counterpart.regulator)]
            : [],
        ),
      ];
      const next = ready
        ? obligationsNextAction(p, issue.key, listed, deps.regimes, naming)
        : setUpProfile;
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
      };
    },
  };
}
