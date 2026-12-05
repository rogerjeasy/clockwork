import type { DrillQueuePort } from '../ports/drillQueue';
import type { DrillStorePort, StoredDrill } from '../ports/drillStore';
import type { IncidentCreator, IncidentProject } from '../ports/incidentCreator';
import type { IncidentSearchPort, TrackedIncident } from '../ports/jira';

// In-memory ports for Drill Mode's service tests, behaving like the adapters:
// one drill per idempotency key, and the beat claimed by compare-and-set.

export interface MemoryDrillStore extends DrillStorePort {
  readonly rows: Map<string, StoredDrill & { readonly requestHash: string; readonly key: string }>;
}

export function createMemoryDrillStore(): MemoryDrillStore {
  const rows: MemoryDrillStore['rows'] = new Map();
  const update = (id: string, change: Partial<StoredDrill>) => {
    const row = rows.get(id);
    if (row) rows.set(id, { ...row, ...change });
  };
  const plain = (row: StoredDrill & { requestHash: string; key: string }): StoredDrill => {
    const { id, status, scenario, projectKey, entityId, compression, startedBy, createdAt } = row;
    const { issue, run, end, report, beat, beatAt } = row;
    return {
      ...{ id, status, scenario, projectKey, entityId, compression, startedBy, createdAt },
      ...{ issue, run, end, report, beat, beatAt },
    };
  };
  return {
    rows,
    reserve(drill) {
      const taken = [...rows.values()].find((row) => row.key === drill.idempotencyKey);
      if (taken) {
        return Promise.resolve({
          outcome: 'exists',
          drill: plain(taken),
          requestHash: taken.requestHash,
        });
      }
      const { idempotencyKey, requestHash, ...request } = drill;
      rows.set(drill.id, {
        ...request,
        status: 'starting',
        issue: null,
        run: null,
        end: null,
        report: null,
        beat: 0,
        beatAt: null,
        requestHash,
        key: idempotencyKey,
      });
      return Promise.resolve({ outcome: 'reserved' });
    },
    get: (id) => Promise.resolve(rows.has(id) ? plain(rows.get(id) as never) : null),
    list: (limit) =>
      Promise.resolve(
        [...rows.values()]
          .filter((row) => row.status !== 'starting')
          .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, limit)
          .map(plain),
      ),
    running: () =>
      Promise.resolve([...rows.values()].filter((row) => row.status === 'running').map(plain)),
    attachIssue(id, issue, run) {
      update(id, { status: 'running', issue, run });
      return Promise.resolve();
    },
    claimBeat(id, beat, at) {
      const row = rows.get(id);
      if (row?.status !== 'running' || row.beat !== beat - 1) return Promise.resolve(false);
      update(id, { beat, beatAt: at });
      return Promise.resolve(true);
    },
    finish(id, end, report) {
      update(id, { status: 'ended', end, report });
      return Promise.resolve();
    },
  };
}

export function createRecordingDrillQueue(): DrillQueuePort & {
  readonly pushed: { drillId: string; beat: number; delaySeconds: number }[];
} {
  const pushed: { drillId: string; beat: number; delaySeconds: number }[] = [];
  return {
    pushed,
    beat(drillId, beat, delaySeconds) {
      pushed.push({ drillId, beat, delaySeconds });
      return Promise.resolve();
    },
  };
}

/** A Jira that creates incidents in memory, numbered from INC-900, created at `createdAt()`. */
export function createFakeIncidentCreator(
  projects: readonly IncidentProject[],
  createdAt: () => string,
): IncidentCreator & {
  readonly created: (Parameters<IncidentCreator['create']>[0] & { key: string; id: string })[];
  readonly search: Pick<IncidentSearchPort, 'incidentsByIds'>;
  readonly issue: (key: string) => TrackedIncident;
} {
  const created: (Parameters<IncidentCreator['create']>[0] & {
    key: string;
    id: string;
    at: string;
  })[] = [];
  const tracked = (issue: (typeof created)[number]): TrackedIncident => ({
    id: issue.id,
    key: issue.key,
    summary: issue.summary,
    projectKey: issue.projectKey,
    projectName: 'Incidents',
    createdAt: issue.at,
    assignee: null,
  });
  return {
    created,
    incidentProjects: () => Promise.resolve(projects),
    create(input) {
      const n = created.length;
      const issue = {
        ...input,
        key: `INC-${String(900 + n)}`,
        id: String(30_000 + n),
        at: createdAt(),
      };
      created.push(issue);
      return Promise.resolve({ key: issue.key, id: issue.id });
    },
    search: {
      incidentsByIds: (ids) =>
        Promise.resolve(created.filter((issue) => ids.includes(issue.id)).map(tracked)),
    },
    issue(key) {
      const found = created.find((issue) => issue.key === key);
      if (!found) throw new Error(`no issue ${key}`);
      return tracked(found);
    },
  };
}
