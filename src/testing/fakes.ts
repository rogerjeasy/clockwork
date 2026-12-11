import { createHash } from 'node:crypto';
import type { EntityProfile } from '@clockwork/shared/rules';
import { EVENT_TYPE } from '../domain/evidence/changes';
import { nextEvent, type EvidenceEvent } from '../domain/evidence/chain';
import { firedEscalations } from '../domain/escalation/escalations';
import { enteredFactsOf } from '../domain/classify/entered';
import { approvalsOf, requestsOf, withdrawalsOf } from '../domain/drafts/approvals';
import { proposalsOf } from '../domain/drafts/proposals';
import { factProposalsOf } from '../domain/classify/factProposals';
import { draftsOf } from '../domain/drafts/stored';
import { affectedServicesOf } from '../domain/impact/affected';
import { foldChanges, type RecordChange } from '../domain/evidence/changes';
import { lastBriefOf } from '../domain/brief/brief';
import { PermissionError } from '../platform/errors';
import type { AccessPort, ProjectAccess } from '../ports/access';
import type { BoardEventsPort } from '../ports/boardEvents';
import type {
  AppendRequest,
  IncidentStorePort,
  LoadedIncident,
  StoredEvent,
} from '../ports/incidentStore';
import type { IncidentTextPort } from '../ports/incidentText';
import type { JiraIssue, JiraPort, JiraUser } from '../ports/jira';
import type { ProfileStorePort } from '../ports/profileStore';
import type { SettingStore, SettingVersion, SettingWrite } from '../ports/settings';

// In-memory ports for service tests. They behave like the adapters' contracts:
// idempotency keys are honoured and records are folded from applied changes.

const sha256 = (input: string) => createHash('sha256').update(input).digest('hex');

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
      ...proposalsOf(changes),
      ...factProposalsOf(changes),
      head:
        changes.length === 0 ? null : { seq: changes.length, hash: `h${String(changes.length)}` },
      demo: changes.some((change) => change.kind === 'demo_marked'),
      lastBrief: lastBriefOf(changes),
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
    loadReports(issueIds) {
      return Promise.resolve(
        issueIds.map((issueId) => {
          const { records, approvals, requests, facts } = loaded(issueId);
          return { records, approvals, requests, facts };
        }),
      );
    },
    chain(issueId) {
      // Hashed for real, as the SQL store writes them, so verification can be tested end to end.
      let last: EvidenceEvent | null = null;
      const events: StoredEvent[] = forIssue(issueId).map((request) => {
        last = nextEvent(
          last,
          {
            issueKey: request.issueKey,
            type: EVENT_TYPE[request.change.kind],
            payload: request.change,
            actor: request.actor,
            at: request.at,
          },
          sha256,
        );
        return { ...last, change: request.change };
      });
      return Promise.resolve(events);
    },
    activeSince(since, limit) {
      const latest = new Map<string, string>();
      const drills = new Set(
        applied
          .filter((request) => request.change.kind === 'drill_started')
          .map((request) => request.issueId),
      );
      for (const request of applied) {
        if (drills.has(request.issueId)) continue;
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

export interface MemorySettingStore<T> extends SettingStore<T> {
  /** Every write that landed, in order. */
  readonly saved: SettingWrite<T>[];
  /** Makes the next save report a conflict, as a concurrent editor would. */
  conflictNext(): void;
  /** The latest version, read at once, for assertions. */
  latest(): SettingVersion<T> | null;
}

/** A setting log in memory, with the SQL log's compare-and-set and idempotency (F1.1 P5). */
export function createMemorySettingStore<T>(
  initial: T | null = null,
  initialAt = '2026-01-01T00:00:00.000Z',
): MemorySettingStore<T> {
  const versions: SettingVersion<T>[] =
    initial === null ? [] : [{ version: 0, doc: initial, by: null, at: initialAt, reason: null }];
  const saved: SettingWrite<T>[] = [];
  const keys = new Map<string, { requestHash: string; version: number }>();
  let conflicts = 0;
  return {
    saved,
    conflictNext() {
      conflicts += 1;
    },
    latest: () => versions.at(-1) ?? null,
    current: () => Promise.resolve(versions.at(-1) ?? null),
    applied(key) {
      const used = keys.get(key);
      return Promise.resolve(used ? { kind: 'applied' as const, ...used } : null);
    },
    history: (limit) => Promise.resolve(versions.toReversed().slice(0, limit)),
    save(write) {
      const used = keys.get(write.idempotencyKey);
      if (used) {
        return Promise.resolve(
          used.requestHash === write.requestHash
            ? { kind: 'repeat' as const, version: used.version }
            : { kind: 'key_reused' as const },
        );
      }
      const latest = versions.at(-1)?.version ?? 0;
      if (conflicts > 0 || write.expectedVersion !== latest) {
        conflicts = Math.max(0, conflicts - 1);
        return Promise.resolve({ kind: 'conflict' as const });
      }
      const version = latest + 1;
      versions.push({ version, doc: write.doc, by: write.by, at: write.at, reason: write.reason });
      saved.push(write);
      keys.set(write.idempotencyKey, { requestHash: write.requestHash, version });
      return Promise.resolve({ kind: 'saved' as const, version });
    },
  };
}

export function createMemoryProfileStore(
  initial: EntityProfile | null = null,
  activatedAt = '2026-01-01T00:00:00.000Z',
): ProfileStorePort & MemorySettingStore<EntityProfile> {
  const log = createMemorySettingStore(initial, activatedAt);
  return {
    ...log,
    get: async () => (await log.current())?.doc ?? null,
    activatedAt: async () => ((await log.current()) ? activatedAt : null),
  };
}

/** Access fixed for every caller; `holders` are the accounts that hold any Clockwork role. */
export function fixedAccess(
  access: ProjectAccess,
  holders: readonly string[] | (() => Promise<readonly string[]>) = [],
): AccessPort {
  return {
    forProject: () => Promise.resolve(access),
    // Site-wide, only group grants count (F1.1 P2); a test of that passes its own.
    forSite: () => Promise.resolve({ roles: [], jiraAdmin: access.jiraAdmin }),
    jiraAdmin: () => Promise.resolve(access.jiraAdmin),
    holders: typeof holders === 'function' ? holders : () => Promise.resolve(holders),
  };
}

export function fakeJira(
  issue: JiraIssue,
  users: readonly JiraUser[] | 'forbidden' = [],
): JiraPort {
  return {
    // Each key is its own issue, with its own id, unless it is the issue given,
    // asked for by its key or, as Jira also accepts, by its id.
    getIssue: (key) =>
      Promise.resolve(
        key === issue.key || key === issue.id ? issue : { ...issue, key, id: `id-${key}` },
      ),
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

/** An incident's description and comments, by id, as the incident text port reads them. */
export function fakeIncidentText(
  description: string,
  comments: Readonly<Record<string, string>> = {},
  restricted: readonly string[] = [],
): IncidentTextPort & { readonly reads: string[] } {
  const reads: string[] = [];
  return {
    reads,
    description: (issueKey) => {
      reads.push(`${issueKey}:description`);
      return Promise.resolve(description);
    },
    comment: (issueKey, commentId) => {
      reads.push(`${issueKey}:comment:${commentId}`);
      const text = comments[commentId];
      return Promise.resolve(
        text === undefined ? null : { text, restricted: restricted.includes(commentId) },
      );
    },
  };
}
