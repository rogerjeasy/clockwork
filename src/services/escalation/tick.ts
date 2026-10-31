import type { EntityProfile, Regime } from '@clockwork/shared/rules';
import { approvalProgress } from '../../domain/drafts/approvals';
import { escalationsDue } from '../../domain/escalation/escalations';
import { evaluate } from '../../domain/evaluate';
import { canonicalJson, type Hasher } from '../../domain/evidence/chain';
import type { RecordChange } from '../../domain/evidence/changes';
import type { CommentPort } from '../../ports/comments';
import type { IncidentStorePort } from '../../ports/incidentStore';
import type { TrackedIncident } from '../../ports/jira';
import type { ProfileStorePort } from '../../ports/profileStore';
import { trackedIncidents, type TrackedIncidentsDeps } from '../incident/trackedIncidents';
import { escalationComment, mentionFor, type Chase } from './escalationComment';

export interface TickDeps {
  readonly search: TrackedIncidentsDeps['search'];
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

// The caps keep a run inside the scheduled trigger's time limit: at most 500
// recent incidents and 500 older ones with recent activity.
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
        if (outcome === 'appended') {
          const { obligation } = next;
          // Where the notice's approval stands, for obligations whose rule asks for one (R7).
          const progress = approvalProgress(obligation, loaded.drafts, loaded.approvals);
          chased.push({
            escalation: next,
            mention,
            ...(obligation.approvals.length > 0 && {
              notice: { version: progress.version, missing: progress.missing },
            }),
          });
        }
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
          escalated += await chase(incident, profile, since, now);
        } catch (error) {
          failures.push({ issueKey: incident.key, error });
        }
      }
      return { profile: true, incidents: incidents.length, escalated, truncated, failures };
    },
  };
}
