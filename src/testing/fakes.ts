import type { EntityProfile } from '@clockwork/shared/rules';
import { foldChanges, type RecordChange } from '../domain/evidence/changes';
import { PermissionError } from '../platform/errors';
import type { AccessPort, ProjectAccess } from '../ports/access';
import type { AppendRequest, IncidentStorePort } from '../ports/incidentStore';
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
  return {
    applied,
    conflictNext(times = 1) {
      conflicts = times;
    },
    load(issueId) {
      const events = forIssue(issueId);
      return Promise.resolve({
        records: foldChanges(events.map((request): RecordChange => request.change)),
        head:
          events.length === 0 ? null : { seq: events.length, hash: `h${String(events.length)}` },
      });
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

export function createMemoryProfileStore(initial: EntityProfile | null = null): ProfileStorePort {
  let profile = initial;
  return {
    get: () => Promise.resolve(profile),
    createIfMissing(next) {
      if (profile) return Promise.resolve(false);
      profile = next;
      return Promise.resolve(true);
    },
  };
}

export function fixedAccess(access: ProjectAccess): AccessPort {
  return { forProject: () => Promise.resolve(access) };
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
