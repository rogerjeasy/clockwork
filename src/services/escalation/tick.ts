import type { Regime } from '@clockwork/shared/rules';
import type { Hasher } from '../../domain/evidence/chain';
import type { CommentPort } from '../../ports/comments';
import type { IncidentStorePort } from '../../ports/incidentStore';
import type { ProfileStorePort } from '../../ports/profileStore';
import { trackedIncidents, type TrackedIncidentsDeps } from '../incident/trackedIncidents';
import type { JqlSync } from '../jql/jqlSync';
import { createEscalator } from './escalator';

export interface TickDeps {
  readonly search: TrackedIncidentsDeps['search'];
  readonly incidents: IncidentStorePort;
  readonly profiles: ProfileStorePort;
  readonly comments: CommentPort;
  /** Keeps each incident's state in JQL current as time moves it on (ADR-46). */
  readonly jql: Pick<JqlSync, 'tracked'>;
  readonly regimes: readonly Regime[];
  readonly now: () => string;
  readonly sha256: Hasher;
}

/** What one run did, for the handler to log. */
export interface TickReport {
  /** False when no entity profile is set up, so no clock can run. */
  readonly profile: boolean;
  readonly incidents: number;
  readonly escalated: number;
  /** True when a cap was reached, so some incidents waited for a later run. */
  readonly truncated: boolean;
  readonly failures: readonly { readonly issueKey: string; readonly error: unknown }[];
}

export interface TickService {
  run(): Promise<TickReport>;
}

// The caps keep a run inside the scheduled trigger's time limit: at most 500
// recent incidents and 500 older ones with recent activity.
const MAX_INCIDENTS = 500;

/**
 * The scheduled tick (ARCHITECTURE.md §12): evaluates recent incidents with the
 * same pure `evaluate()` the board uses, records each newly crossed threshold
 * as evidence, then chases the owners in one internal comment per incident.
 * Drill incidents run on their own timeline, driven by the drill queue (ADR-39).
 */
export function createTickService(deps: TickDeps): TickService {
  const escalator = createEscalator(deps);
  return {
    async run() {
      const [profile, since] = await Promise.all([
        deps.profiles.get(),
        deps.profiles.activatedAt(),
      ]);
      if (!profile || since === null) {
        return { profile: false, incidents: 0, escalated: 0, truncated: false, failures: [] };
      }
      const now = deps.now();
      const found = await trackedIncidents(deps, {
        now,
        recentLimit: MAX_INCIDENTS,
        activeLimit: MAX_INCIDENTS,
      });
      const incidents = [...found.recent, ...found.older];
      const truncated = found.recentCapped || found.activeCapped;
      let escalated = 0;
      const failures: { issueKey: string; error: unknown }[] = [];
      // One at a time: the run stays well inside Forge SQL and Jira rate limits.
      for (const incident of incidents) {
        try {
          escalated += await escalator.escalate(incident, profile, since, now, 'real');
        } catch (error) {
          failures.push({ issueKey: incident.key, error });
        }
        // Time alone turns running into due soon and overdue, with no change to
        // write after: the tick is what keeps the property current. It never throws.
        await deps.jql.tracked(incident, profile);
      }
      return { profile: true, incidents: incidents.length, escalated, truncated, failures };
    },
  };
}
