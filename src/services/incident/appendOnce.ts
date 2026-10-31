import { canonicalJson, type Hasher } from '../../domain/evidence/chain';
import type { RecordChange } from '../../domain/evidence/changes';
import { UpstreamUnavailable, ValidationError } from '../../platform/errors';
import type { BoardEventsPort } from '../../ports/boardEvents';
import type { ChainHead, IncidentStorePort } from '../../ports/incidentStore';
import type { JiraIssue } from '../../ports/jira';

// A collision means someone else changed the incident between our read and
// write; three fresh reads and re-validations are plenty for a human-paced board.
const MAX_ATTEMPTS = 3;
const KEY_REUSED =
  'This request was already used for a different action. Reopen the dialog and try again.';
const BUSY = 'Several people are changing this incident at once. Try again.';

/** What a change is validated against: the incident as loaded, at its chain head. */
export interface AppendContext {
  readonly issue: JiraIssue;
  readonly head: ChainHead | null;
  readonly now: string;
}

export interface AppendOnceDeps {
  readonly incidents: IncidentStorePort;
  readonly sha256: Hasher;
  readonly events: BoardEventsPort;
}

export interface AppendOnceRequest<C extends AppendContext, R> {
  readonly load: () => Promise<C>;
  readonly idempotencyKey: string;
  /** The request's content without its key: equal content hashes equal. */
  readonly request: Readonly<Record<string, unknown>>;
  readonly actor: string;
  /**
   * Validates against the loaded incident and returns the change, or throws;
   * null when the incident already says this, so there is nothing to record.
   */
  readonly change: (context: C) => RecordChange | null;
  /** What the caller gets back, from the incident as it now stands. */
  readonly answer: (context: C) => Promise<R>;
  /** False for evidence that changes no view (an export), so open panels do not refetch. */
  readonly announce?: boolean;
}

/**
 * One recorded action on an incident (ARCHITECTURE.md §6): the idempotency key
 * is checked before any rule, so a retry of an action that succeeded answers
 * with the current state instead of a stale-state error; the change is
 * validated against the incident as loaded and appended right after that
 * state, or re-validated if it moved.
 */
export async function appendOnce<C extends AppendContext, R>(
  deps: AppendOnceDeps,
  request: AppendOnceRequest<C, R>,
): Promise<R> {
  const requestHash = deps.sha256(canonicalJson(request.request));
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const context = await request.load();
    const applied = await deps.incidents.findApplied(request.idempotencyKey);
    if (applied) {
      if (applied.issueId !== context.issue.id || applied.requestHash !== requestHash) {
        throw new ValidationError(KEY_REUSED);
      }
      return request.answer(context);
    }
    const change = request.change(context);
    if (change === null) return request.answer(context);
    const outcome = await deps.incidents.append({
      issueId: context.issue.id,
      issueKey: context.issue.key,
      expectedHead: context.head,
      idempotencyKey: request.idempotencyKey,
      requestHash,
      change,
      actor: request.actor,
      at: context.now,
    });
    if (outcome === 'appended') {
      if (request.announce !== false) await deps.events.boardChanged(request.actor);
      return request.answer(await request.load());
    }
  }
  throw new UpstreamUnavailable(BUSY);
}

/** What a request asks for, without its idempotency key. */
export function withoutKey(
  action: string,
  input: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  return {
    action,
    ...Object.fromEntries(Object.entries(input).filter(([field]) => field !== 'idempotencyKey')),
  };
}
