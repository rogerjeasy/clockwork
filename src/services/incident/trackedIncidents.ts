import { addCalendarDays } from '@clockwork/shared/time';
import type { IncidentStorePort } from '../../ports/incidentStore';
import type { IncidentSearchPort, TrackedIncident } from '../../ports/jira';

// Clocks anchored on awareness close well within 90 days of it. Clocks anchored
// on a later decision, submission or extension follow an event, so incidents
// with events in the last 180 days are watched too.
const CREATED_LOOKBACK_DAYS = 90;
const ACTIVE_LOOKBACK_DAYS = 180;

export interface TrackedIncidentsDeps {
  readonly search: Pick<IncidentSearchPort, 'recentIncidents' | 'incidentsByIds'>;
  readonly incidents: Pick<IncidentStorePort, 'activeSince'>;
}

export interface TrackedIncidents {
  /** Created in the last 90 days, newest first. */
  readonly recent: readonly TrackedIncident[];
  /** Created earlier, with evidence in the last 180 days, most recently active first. */
  readonly older: readonly TrackedIncident[];
  /** True when `recentLimit` incidents were found, so newer ones may have pushed some out. */
  readonly recentCapped: boolean;
  /** True when `activeLimit` active incidents were found, so some may be missing. */
  readonly activeCapped: boolean;
}

/**
 * The incidents whose clocks may still run (ARCHITECTURE.md §12), each once.
 * The tick and the pages across incidents use the same set, so the wall and the
 * escalation comments never disagree. Searched as whoever the search port acts
 * for: the app for the tick, the user for pages, where Jira leaves out issues
 * the caller cannot browse.
 */
export async function trackedIncidents(
  deps: TrackedIncidentsDeps,
  options: {
    readonly now: string;
    readonly recentLimit: number;
    readonly activeLimit: number;
    readonly projectKey?: string;
  },
): Promise<TrackedIncidents> {
  const { now, projectKey } = options;
  const [recent, active] = await Promise.all([
    deps.search.recentIncidents(
      addCalendarDays(now, -CREATED_LOOKBACK_DAYS, 'UTC'),
      options.recentLimit,
      projectKey,
    ),
    deps.incidents.activeSince(
      addCalendarDays(now, -ACTIVE_LOOKBACK_DAYS, 'UTC'),
      options.activeLimit,
    ),
  ]);
  const known = new Set(recent.map((incident) => incident.id));
  const missing = active.filter((issueId) => !known.has(issueId));
  const found = missing.length > 0 ? await deps.search.incidentsByIds(missing, projectKey) : [];
  // Jira answers in its own order, leaving out what the caller cannot see; keep
  // the store's order, most recently active first.
  const byId = new Map(found.map((incident) => [incident.id, incident]));
  return {
    recent,
    older: missing.flatMap((issueId) => {
      const incident = byId.get(issueId);
      return incident ? [incident] : [];
    }),
    recentCapped: recent.length >= options.recentLimit,
    activeCapped: active.length >= options.activeLimit,
  };
}
