import type { EntityProfile, Regime } from '@clockwork/shared/rules';
import { addCalendarDays } from '@clockwork/shared/time';
import { escalationsDue } from '../../domain/escalation/escalations';
import { evaluate } from '../../domain/evaluate';
import { canonicalJson, type Hasher } from '../../domain/evidence/chain';
import type { RecordChange } from '../../domain/evidence/changes';
import type { CommentPort } from '../../ports/comments';
import type { IncidentStorePort } from '../../ports/incidentStore';
import type { IncidentSearchPort, TrackedIncident } from '../../ports/jira';
import type { ProfileStorePort } from '../../ports/profileStore';
import { escalationComment, mentionFor, type Chase } from './escalationComment';

export interface TickDeps {
  readonly search: IncidentSearchPort;
  readonly incidents: IncidentStorePort;
  readonly profiles: ProfileStorePort;
  readonly comments: CommentPort;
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

// Clocks anchored on awareness close well within 90 days of it. Clocks anchored
// on a later decision, submission or extension follow an event, so incidents
// with events in the last 180 days are watched too. The caps keep a run inside
// the scheduled trigger's time limit.
const CREATED_LOOKBACK_DAYS = 90;
const ACTIVE_LOOKBACK_DAYS = 180;
const MAX_INCIDENTS = 500;
// Each step records one escalation or absorbs one conflicting write; an
// incident needing more catches up on the next run.
const MAX_STEPS = 50;
const SYSTEM_ACTOR = 'system';

/**
 * The scheduled tick (ARCHITECTURE.md §12): evaluates recent incidents with the
 * same pure `evaluate()` the board uses, records each newly crossed threshold
 * as evidence, then chases the owners in one internal comment per incident.
 */
export function createTickService(deps: TickDeps): TickService {
  async function chase(
    incident: TrackedIncident,
    profile: EntityProfile,
    since: string,
    now: string,
  ): Promise<number> {
    const chased: Chase[] = [];
    try {
      for (let step = 0; step < MAX_STEPS; step += 1) {
        const loaded = await deps.incidents.load(incident.id);
        const evaluation = evaluate({
          profile,
          regimes: deps.regimes,
          incident: { awarenessAt: incident.createdAt, ...loaded.records },
          now,
        });
        const [next] = escalationsDue(evaluation, loaded.escalated, since);
        if (!next) break;
        const mention = mentionFor(next.obligation, incident.assignee);
        const change: RecordChange = {
          kind: 'escalation',
          obligationKey: next.obligation.key,
          threshold: next.threshold,
          ...next.window,
          extensionId: next.extensionId,
          mentioned: mention === null ? [] : [mention],
        };
        // Recorded before the comment is posted: a duplicated tick then finds the
        // key taken and stays quiet, so nobody is ever chased twice.
        const outcome = await deps.incidents.append({
          issueId: incident.id,
          issueKey: incident.key,
          expectedHead: loaded.head,
          idempotencyKey: deps.sha256(`${incident.id}|${next.key}`),
          requestHash: deps.sha256(canonicalJson(change)),
          change,
          actor: SYSTEM_ACTOR,
          at: now,
        });
        if (outcome === 'appended') chased.push({ escalation: next, mention });
      }
    } finally {
      // Whatever was recorded is never offered again, so it is chased now, even
      // when a later step failed; that failure still reaches the report.
      if (chased.length > 0) {
        await deps.comments.addInternal(incident.id, escalationComment(chased, now, profile));
      }
    }
    return chased.length;
  }

  /** Recent incidents, then older ones with recent activity, each once. */
  async function candidates(now: string) {
    const [recent, active] = await Promise.all([
      deps.search.recentIncidents(
        addCalendarDays(now, -CREATED_LOOKBACK_DAYS, 'UTC'),
        MAX_INCIDENTS,
      ),
      deps.incidents.activeSince(addCalendarDays(now, -ACTIVE_LOOKBACK_DAYS, 'UTC'), MAX_INCIDENTS),
    ]);
    const known = new Set(recent.map((incident) => incident.id));
    const missing = active.filter((issueId) => !known.has(issueId));
    const older = missing.length > 0 ? await deps.search.incidentsByIds(missing) : [];
    return {
      incidents: [...recent, ...older],
      truncated: recent.length >= MAX_INCIDENTS || active.length >= MAX_INCIDENTS,
    };
  }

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
      const { incidents, truncated } = await candidates(now);
      let escalated = 0;
      const failures: { issueKey: string; error: unknown }[] = [];
      // One at a time: the run stays well inside Forge SQL and Jira rate limits.
      for (const incident of incidents) {
        try {
          escalated += await chase(incident, profile, since, now);
        } catch (error) {
          failures.push({ issueKey: incident.key, error });
        }
      }
      return { profile: true, incidents: incidents.length, escalated, truncated, failures };
    },
  };
}
