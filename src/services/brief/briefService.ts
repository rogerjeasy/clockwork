import type { AwarenessView, BriefAnswer } from '@clockwork/shared';
import type { Regime } from '@clockwork/shared/rules';
import { formatDual } from '@clockwork/shared/time';
import {
  briefContent,
  incidentBrief,
  type BriefAwareness,
  type BriefSource,
} from '../../domain/brief/brief';
import { incidentNow } from '../../domain/drill/drill';
import type { Hasher } from '../../domain/evidence/chain';
import { PermissionError } from '../../platform/errors';
import type { BoardEventsPort } from '../../ports/boardEvents';
import type { CommentPort } from '../../ports/comments';
import type { IncidentStorePort } from '../../ports/incidentStore';
import type { JiraPort } from '../../ports/jira';
import type { ProfileStorePort } from '../../ports/profileStore';
import { incidentNextAction } from '../agent/lists';
import type { AwarenessService, Site } from '../awareness/awarenessService';
import type { ClockService } from '../clocks/clockService';
import { appendOnce } from '../incident/appendOnce';
import { briefComment, briefHeadline } from './briefComment';
import { BRIEF_COPY } from './copy';

export interface BriefServiceDeps {
  /** Reads the incident as the caller: also the view check, since Jira refuses what they cannot browse. */
  readonly jira: Pick<JiraPort, 'getIssue'>;
  readonly clocks: Pick<ClockService, 'getBoard'>;
  readonly awareness: Pick<AwarenessService, 'get'>;
  readonly profiles: Pick<ProfileStorePort, 'get'>;
  readonly incidents: IncidentStorePort;
  readonly events: BoardEventsPort;
  /** Posts as the app (ARCHITECTURE.md §15), after the board was read as the caller. */
  readonly comments: CommentPort;
  /**
   * Whether Jira lets the caller comment on the issue, asked as them. The app
   * posts the comment, so Jira cannot refuse it on the caller's behalf.
   */
  readonly mayComment: (issueKey: string) => Promise<boolean>;
  readonly regimes: readonly Regime[];
  readonly sha256: Hasher;
  readonly newId: () => string;
  readonly now: () => string;
}

export interface PostBriefRequest {
  readonly issueKey: string;
  /** The account the invocation names: the Rovo user, or an automation rule's connection user. */
  readonly actor: string;
  readonly source: BriefSource;
  readonly site: Site;
}

export interface BriefService {
  /**
   * Posts the incident's regulatory brief as one internal comment and records
   * it (ADR-46), unless the last brief recorded says the same. Changes no
   * clock, decision or notice.
   */
  post(request: PostBriefRequest): Promise<BriefAnswer>;
}

/** The awareness review as the brief reads it: where and when, never a sign's words. */
function awarenessOf(view: AwarenessView): BriefAwareness {
  const { earliest } = view;
  return {
    verdict: view.verdict,
    awarenessAt: view.awarenessAt,
    earliest: earliest && { kind: earliest.kind, at: earliest.at },
  };
}

export function createBriefService(deps: BriefServiceDeps): BriefService {
  /** The brief of the board as the caller sees it now. */
  async function build({ issueKey, actor, site }: PostBriefRequest) {
    const [board, profile, signs] = await Promise.all([
      deps.clocks.getBoard(issueKey, actor),
      deps.profiles.get(),
      // The review reads its sources within a budget and reports slow ones as
      // unavailable; a brief without the earlier sign beats no brief at all.
      deps.awareness.get(issueKey, actor, site).catch(() => null),
    ]);
    // The first entity is the profile's home, as escalation comments read it.
    const zone = profile?.entities[0]?.zone ?? 'UTC';
    const time = (iso: string, regulatorZone?: string | null) => ({
      utc: iso,
      local: formatDual(iso, regulatorZone ?? zone),
    });
    const next = incidentNextAction({ time }, board, deps.regimes);
    return incidentBrief({
      board,
      next,
      awareness: signs && awarenessOf(signs),
      zone,
    });
  }

  return {
    async post(request) {
      if (!(await deps.mayComment(request.issueKey))) {
        throw new PermissionError(BRIEF_COPY.mayNotComment);
      }
      const brief = await build(request);
      const contentHash = deps.sha256(briefContent(brief));
      const answer = {
        issueKey: brief.issueKey,
        headline: briefHeadline(brief),
        nextAction: brief.next,
        note: BRIEF_COPY.people,
      };
      const issue = await deps.jira.getIssue(request.issueKey);
      const loaded = await deps.incidents.load(issue.id);
      if (loaded.lastBrief?.contentHash === contentHash) {
        return { ...answer, posted: false, reason: 'unchanged' };
      }
      // Posted before it is recorded: a comment Jira refuses leaves no record,
      // so the next call posts it. Two calls racing can both post the same brief.
      const commentId = await deps.comments.addInternal(issue.id, briefComment(brief));
      const id = deps.newId();
      await appendOnce(deps, {
        load: async () => {
          const current = await deps.incidents.load(issue.id);
          return {
            issue,
            head: current.head,
            lastHash: current.lastBrief?.contentHash ?? null,
            // A drill's events carry its virtual time (ADR-39).
            now: incidentNow(current.records, deps.now()),
          };
        },
        idempotencyKey: `brief:${id}`,
        request: { action: 'brief.post', issueKey: issue.key, contentHash },
        actor: request.actor,
        // Evidence of what the team was told; no view changes, so open panels keep their state.
        announce: false,
        change: (context) =>
          context.lastHash === contentHash
            ? null
            : {
                kind: 'brief_posted',
                brief: {
                  id,
                  contentHash,
                  commentId,
                  source: request.source,
                  by: request.actor,
                  at: context.now,
                },
              },
        answer: () => Promise.resolve(null),
      });
      return { ...answer, posted: true, ...(commentId !== null && { commentId }) };
    },
  };
}
