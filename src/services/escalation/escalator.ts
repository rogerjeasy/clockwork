import type { EntityProfile, Regime } from '@clockwork/shared/rules';
import { approvalProgress } from '../../domain/drafts/approvals';
import { incidentNow } from '../../domain/drill/drill';
import { escalationsDue } from '../../domain/escalation/escalations';
import { evaluate } from '../../domain/evaluate';
import { canonicalJson, type Hasher } from '../../domain/evidence/chain';
import type { RecordChange } from '../../domain/evidence/changes';
import type { CommentBody, CommentPort } from '../../ports/comments';
import type { IncidentStorePort } from '../../ports/incidentStore';
import type { TrackedIncident } from '../../ports/jira';
import { escalationComment, mentionFor, type Chase } from './escalationComment';
import { effectiveAwareness } from '../../domain/awareness/effective';

export interface EscalatorDeps {
  readonly incidents: IncidentStorePort;
  readonly comments: CommentPort;
  readonly regimes: readonly Regime[];
  readonly sha256: Hasher;
}

/** Which incidents a caller drives: the tick real ones, the drill queue drills (ADR-39). */
export type Timeline = 'real' | 'drill';

export interface Escalator {
  /**
   * Records each newly crossed threshold of one incident as evidence, then
   * chases the owners in one internal comment. Returns how many it recorded;
   * an incident on the other timeline is left alone.
   */
  escalate(
    incident: TrackedIncident,
    profile: EntityProfile,
    since: string,
    realNow: string,
    timeline: Timeline,
  ): Promise<number>;
}

// Each step records one escalation or absorbs one conflicting write; an
// incident needing more catches up on the next run.
const MAX_STEPS = 50;
const SYSTEM_ACTOR = 'system';
const UNPOSTED_ATTEMPTS = 3;

/**
 * One incident's escalation (ARCHITECTURE.md §12), evaluated with the same pure
 * `evaluate()` the board uses, at the incident's own time: real time, or a
 * drill's virtual time.
 */
export function createEscalator(deps: EscalatorDeps): Escalator {
  // The escalations stay recorded, so nobody is chased twice; this says the
  // comment never reached them (ADR-50), so the evidence never claims a chase.
  async function recordUnposted(incident: TrackedIncident, chased: readonly Chase[], at: string) {
    const change: RecordChange = {
      kind: 'escalation_unposted',
      escalations: chased.map(({ escalation }) => ({
        obligationKey: escalation.obligation.key,
        threshold: escalation.threshold,
      })),
    };
    const requestHash = deps.sha256(canonicalJson(change));
    const idempotencyKey = deps.sha256(`${incident.id}|unposted|${requestHash}`);
    // Another change may land between the read and the write: read the head again.
    for (let attempt = 0; attempt < UNPOSTED_ATTEMPTS; attempt += 1) {
      const outcome = await deps.incidents.append({
        issueId: incident.id,
        issueKey: incident.key,
        expectedHead: (await deps.incidents.load(incident.id)).head,
        idempotencyKey,
        requestHash,
        change,
        actor: SYSTEM_ACTOR,
        at,
      });
      if (outcome !== 'conflict') return;
    }
  }

  async function post(
    incident: TrackedIncident,
    body: CommentBody,
    chased: readonly Chase[],
    at: string,
  ) {
    try {
      await deps.comments.addInternal(incident.id, body);
    } catch (error) {
      // Jira's refusal is what the caller must see; a failure to record it
      // must not replace it.
      await recordUnposted(incident, chased, at).catch(() => undefined);
      throw error;
    }
  }

  return {
    async escalate(incident, profile, since, realNow, timeline) {
      const chased: Chase[] = [];
      let now = realNow;
      // Stamped as a drill when Jira created it: not real even before its
      // drill has started on the chain (ADR-39).
      if (timeline === 'real' && incident.drillId !== undefined) return 0;
      try {
        for (let step = 0; step < MAX_STEPS; step += 1) {
          const loaded = await deps.incidents.load(incident.id);
          if ((loaded.records.drill !== undefined) !== (timeline === 'drill')) break;
          now = incidentNow(loaded.records, realNow);
          const evaluation = evaluate({
            profile,
            regimes: deps.regimes,
            incident: {
              awarenessAt: effectiveAwareness(incident.createdAt, loaded.records),
              ...loaded.records,
            },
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
          // Recorded before the comment is posted: a duplicated run then finds the
          // key taken and stays quiet, so nobody is ever chased twice. If Jira then
          // refuses the comment, escalation_unposted says so (ADR-50).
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
        // when a later step failed; that failure still reaches the caller.
        if (chased.length > 0) {
          const body = escalationComment(chased, now, profile, { drill: timeline === 'drill' });
          await post(incident, body, chased, now);
        }
      }
      return chased.length;
    },
  };
}
