import type { EntityProfile } from '@clockwork/shared/rules';
import { firedEscalations } from '../domain/escalation/escalations';
import { enteredFactsOf } from '../domain/classify/entered';
import { approvalsOf, requestsOf, withdrawalsOf } from '../domain/drafts/approvals';
import { draftsOf } from '../domain/drafts/stored';
import { affectedServicesOf } from '../domain/impact/affected';
import { foldChanges, type RecordChange } from '../domain/evidence/changes';
import { PermissionError } from '../platform/errors';
import type { AccessPort, ProjectAccess } from '../ports/access';
import type { BoardEventsPort } from '../ports/boardEvents';
import type { AppendRequest, IncidentStorePort, LoadedIncident } from '../ports/incidentStore';
import type { JiraIssue, JiraPort, JiraUser } from '../ports/jira';
import type { ProfileStorePort } from '../ports/profileStore';

// In-memory ports for service tests. They behave like the adapters' contracts:
// idempotency keys are honoured and records are folded from applied changes.

export interface MemoryIncidentStore extends IncidentStorePort {
  /** Every request appended, in order. */
  readonly applied: AppendRequest[];
  /** Makes the next N appends report a conflict, as a concurrent writer would. */
  conflictNext(times?: number): void;
}

export function createMemoryIncidentStore(): MemoryIncidentStore {
  const applied: AppendRequest[] = [];
  let conflicts = 0;
  const forIssue = (issueId: string) => applied.filter((request) => request.issueId === issueId);
  const loaded = (issueId: string): LoadedIncident => {
    const changes = forIssue(issueId).map((request): RecordChange => request.change);
    return {
      records: foldChanges(changes),
      escalated: firedEscalations(changes),
      affected: affectedServicesOf(changes),
      facts: enteredFactsOf(changes),
      drafts: draftsOf(changes),
      approvals: approvalsOf(changes),
      withdrawals: withdrawalsOf(changes),
      requests: requestsOf(changes),
      head:
        changes.length === 0 ? null : { seq: changes.length, hash: `h${String(changes.length)}` },
    };
  };
  return {
    applied,
    conflictNext(times = 1) {
      conflicts = times;
    },
    load(issueId) {
      return Promise.resolve(loaded(issueId));
    },
    loadMany(issueIds) {
      return Promise.resolve(issueIds.map(loaded));
    },
    activeSince(since, limit) {
      const latest = new Map<string, string>();
      for (const request of applied) {
        if (request.at >= since && request.at > (latest.get(request.issueId) ?? '')) {
          latest.set(request.issueId, request.at);
        }
      }
      return Promise.resolve(
        [...latest.entries()]
          .toSorted(([, a], [, b]) => b.localeCompare(a))
          .map(([issueId]) => issueId)
          .slice(0, limit),
      );
    },
    findApplied(idempotencyKey) {
      const found = applied.find((request) => request.idempotencyKey === idempotencyKey);
      return Promise.resolve(
        found ? { issueId: found.issueId, requestHash: found.requestHash } : null,
      );
    },
    append(request) {
      if (applied.some((done) => done.idempotencyKey === request.idempotencyKey)) {
        return Promise.resolve('duplicate');
      }
      const length = forIssue(request.issueId).length;
      if (conflicts > 0 || (request.expectedHead?.seq ?? 0) !== length) {
        conflicts = Math.max(0, conflicts - 1);
        return Promise.resolve('conflict');
      }
      applied.push(request);
      return Promise.resolve('appended');
    },
  };
}

export function createMemoryProfileStore(
  initial: EntityProfile | null = null,
  activatedAt = '2026-01-01T00:00:00.000Z',
): ProfileStorePort {
  let profile = initial;
  return {
    get: () => Promise.resolve(profile),
    activatedAt: () => Promise.resolve(profile ? activatedAt : null),
    createIfMissing(next) {
      if (profile) return Promise.resolve(false);
      profile = next;
      return Promise.resolve(true);
    },
    replace(expected, next) {
      if (JSON.stringify(profile) !== JSON.stringify(expected)) return Promise.resolve(false);
      profile = next;
      return Promise.resolve(true);
    },
  };
}

/** Access fixed for every caller; `holders` are the accounts that hold any Clockwork role. */
export function fixedAccess(
  access: ProjectAccess,
  holders: readonly string[] | (() => Promise<readonly string[]>) = [],
): AccessPort {
  return {
    forProject: () => Promise.resolve(access),
    holders: typeof holders === 'function' ? holders : () => Promise.resolve(holders),
  };
}

export function fakeJira(
  issue: JiraIssue,
  users: readonly JiraUser[] | 'forbidden' = [],
): JiraPort {
  return {
    // Each key is its own issue, with its own id, unless it is the issue given.
    getIssue: (key) =>
      Promise.resolve({ ...issue, key, id: key === issue.key ? issue.id : `id-${key}` }),
    getUsers: (ids) =>
      users === 'forbidden'
        ? Promise.reject(new PermissionError())
        : Promise.resolve(users.filter((user) => ids.includes(user.accountId))),
  };
}

/** Records who each board-changed signal was sent for. */
export function createRecordingEvents(): BoardEventsPort & { readonly sent: string[] } {
  const sent: string[] = [];
  return {
    sent,
    boardChanged(by) {
      sent.push(by);
      return Promise.resolve();
    },
  };
}
