import type { WallIncident, WallObligation, WallView } from '@clockwork/shared';
import type { EntityProfile, Regime } from '@clockwork/shared/rules';
import { approvalProgress } from '../../domain/drafts/approvals';
import { drillMark, incidentNow } from '../../domain/drill/drill';
import { evaluate } from '../../domain/evaluate';
import { stillOwed } from '../../domain/obligations/closing';
import type { ObligationView } from '../../domain/obligations/view';
import { NotFoundError } from '../../platform/errors';
import type { ImpactCataloguePort } from '../../ports/impactCatalogue';
import type { IncidentStorePort, LoadedIncident } from '../../ports/incidentStore';
import type { IncidentSearchPort, JiraPort, JiraUser, TrackedIncident } from '../../ports/jira';
import type { ProfileStorePort } from '../../ports/profileStore';
import { decisionOf } from '../clocks/boardMapper';
import { trackedIncidents } from '../incident/trackedIncidents';
import { effectiveAwareness } from '../../domain/awareness/effective';

export interface WallDeps {
  /** Acts as the user: Jira returns only the incidents the caller may open (F4.4 D4). */
  readonly search: IncidentSearchPort;
  readonly incidents: Pick<IncidentStorePort, 'activeSince' | 'loadMany'>;
  readonly profiles: Pick<ProfileStorePort, 'get'>;
  readonly catalogue: Pick<ImpactCataloguePort, 'get'>;
  readonly jira: Pick<JiraPort, 'getUsers'>;
  readonly regimes: readonly Regime[];
  readonly now: () => string;
}

export interface WallService {
  /** The wall across every project the caller can see, or one project's when `projectKey` is set. */
  get(projectKey: string | null): Promise<WallView>;
}

// ARCHITECTURE.md §16: a read covers 200 recent incidents and 200 older active
// ones (F4.4 D5). Many more ids are read from the store than shown, because
// Jira drops the ones the caller cannot see, or that are in another project.
const LIMIT = 200;
const ACTIVE_IDS = 1_000;

/**
 * The Clock Board across incidents (F4.4): the incidents the caller can open,
 * evaluated with the same pure `evaluate()` as the panel, reduced to their open
 * obligations. Read-only; acting happens in the incident.
 */
export function createWallService(deps: WallDeps): WallService {
  function toWallObligation(view: ObligationView, loaded: LoadedIncident): WallObligation {
    const { version, approved } = approvalProgress(view, loaded.drafts, loaded.approvals);
    return {
      key: view.key,
      entityId: view.entityId,
      regime: view.regime,
      kind: view.kind,
      label: view.label,
      counterpart: view.counterpart,
      ownerRole: view.ownerRole,
      ownerAccount: view.ownerAccount,
      awaitingDecision: view.awaitingDecision,
      decision: decisionOf(view, deps.regimes),
      state: view.state,
      timing: view.timing,
      startedAt: view.startedAt,
      dueAt: view.dueAt,
      mode: view.mode,
      approvals: [...view.approvals],
      approval: { version, approved: approved.map(({ role, by, at }) => ({ role, by, at })) },
    };
  }

  function toWallIncident(
    incident: TrackedIncident,
    loaded: LoadedIncident,
    profile: EntityProfile,
    now: string,
  ): WallIncident {
    const evaluation = evaluate({
      profile,
      regimes: deps.regimes,
      incident: {
        awarenessAt: effectiveAwareness(incident.createdAt, loaded.records),
        ...loaded.records,
      },
      // A drill runs on its own virtual timeline (ADR-39).
      now: incidentNow(loaded.records, now),
    });
    return {
      issueKey: incident.key,
      summary: incident.summary,
      project: { key: incident.projectKey, name: incident.projectName },
      awarenessAt: effectiveAwareness(incident.createdAt, loaded.records),
      decisions: decisionsOf(loaded),
      obligations: evaluation.obligations
        // Finished obligations stay on the incident's own board; the wall shows what is still owed.
        .filter(stillOwed)
        .map((obligation) => toWallObligation(obligation, loaded)),
      ...(loaded.records.drill && { drill: drillMark(loaded.records.drill) }),
    };
  }

  /** The latest decision per regime and entity set, oldest first, negative ones included. */
  function decisionsOf(loaded: LoadedIncident): WallIncident['decisions'] {
    const latest = new Map<string, WallIncident['decisions'][number]>();
    for (const decision of loaded.records.decisions) {
      const regime = deps.regimes.find((candidate) => candidate.id === decision.regimeId);
      // A decision for a regime this version no longer ships stays on the incident's board.
      if (!regime) continue;
      const entityIds = decision.entityIds.toSorted();
      latest.delete(`${regime.id}|${entityIds.join(',')}`);
      latest.set(`${regime.id}|${entityIds.join(',')}`, {
        regimeId: regime.id,
        regimeShortName: regime.short_name,
        outcomeLabel:
          regime.trigger.outcomes.find((outcome) => outcome.id === decision.outcome)?.label ??
          decision.outcome,
        entityIds,
        decidedAt: decision.decidedAt,
      });
    }
    return [...latest.values()];
  }

  /** Names for owners and deciders. A courtesy: the wall shows without them. */
  async function namesFor(incidents: readonly WallIncident[]) {
    const accounts = [
      ...new Set(
        incidents.flatMap((incident) =>
          incident.obligations.flatMap((o) => [o.ownerAccount, o.decision?.decidedBy ?? null]),
        ),
      ),
    ].filter((account) => account !== null);
    if (accounts.length === 0) return { people: [], degraded: false };
    try {
      return { people: await deps.jira.getUsers(accounts), degraded: false };
    } catch {
      return { people: [] as readonly JiraUser[], degraded: true };
    }
  }

  return {
    async get(projectKey) {
      const now = deps.now();
      const [profile, stored, project] = await Promise.all([
        deps.profiles.get(),
        deps.catalogue.get(),
        projectKey === null ? null : deps.search.project(projectKey),
      ]);
      if (projectKey !== null && project === null) {
        throw new NotFoundError('This project does not exist or you cannot see it.');
      }
      const readiness: WallView['readiness'] = [
        { item: 'profile', ok: profile !== null },
        { item: 'catalogue', ok: stored !== null },
        ...(project ? [{ item: 'issue_types' as const, ok: project.hasIncidentTypes }] : []),
      ];
      const base = {
        generatedAt: now,
        entities: (profile?.entities ?? []).map(({ id, name }) => ({ id, name })),
        project: project && { key: project.key, name: project.name },
        limit: LIMIT,
        readiness,
      };
      // No profile, no clocks (F4 D7): nothing to evaluate.
      if (!profile) {
        return {
          ...base,
          profile: 'missing',
          truncated: false,
          incidents: [],
          people: [],
          degraded: [],
        };
      }
      const found = await trackedIncidents(deps, {
        now,
        recentLimit: LIMIT,
        activeLimit: ACTIVE_IDS,
        ...(projectKey !== null && { projectKey }),
      });
      const shown = [...found.recent, ...found.older.slice(0, LIMIT)];
      const truncated = found.recentCapped || found.activeCapped || found.older.length > LIMIT;
      const loaded = await deps.incidents.loadMany(shown.map((incident) => incident.id));
      const incidents = shown
        .flatMap((incident, index) => {
          const records = loaded[index];
          // Stamped as a drill but not started yet: neither real nor a drill to show (ADR-39).
          const starting = incident.drillId !== undefined && !records?.records.drill;
          return records && !starting ? [toWallIncident(incident, records, profile, now)] : [];
        })
        .filter((incident) => incident.obligations.length > 0);
      const names = await namesFor(incidents);
      return {
        ...base,
        profile: 'ready',
        truncated,
        incidents,
        people: names.people.map(({ accountId, displayName }) => ({ accountId, displayName })),
        degraded: names.degraded ? ['people'] : [],
      };
    },
  };
}
