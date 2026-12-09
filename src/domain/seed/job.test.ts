import { describe, expect, it } from 'vitest';
import {
  beginJob,
  EMPTY_CREATED,
  incidentIntended,
  incidentNoted,
  jobStatus,
  openIntent,
  unnotedIntents,
  nextStep,
  STALE_AFTER_MS,
  stepFailed,
  stepFinished,
  stepStarted,
  type SeedJob,
} from './job';

const T0 = '2026-12-05T10:00:00.000Z';
const T1 = '2026-12-05T10:00:05.000Z';
const LATE = new Date(Date.parse(T0) + STALE_AFTER_MS + 1).toISOString();
const PROJECT = { key: 'INC', name: 'Incidents', id: '10000', issueTypeId: '10005' };
const seed = (runId = 'r1', project: typeof PROJECT | null = PROJECT) =>
  ({ runId, operation: 'seed', by: 'acc-admin', project }) as const;

function started(): SeedJob {
  const begun = beginJob(null, seed(), T0);
  if (begun.kind !== 'started') throw new Error('expected a start');
  return begun.job;
}

function finishAll(job: SeedJob, at = T1): SeedJob {
  let current = job;
  for (let step = nextStep(current); step !== null; step = nextStep(current)) {
    current = stepFinished(current, step, { status: 'done', note: null, count: null }, at);
  }
  return current;
}

describe('beginJob (F12)', () => {
  it('starts a seed with every step pending, in order, nothing created yet', () => {
    const job = started();
    expect(job.steps.map((s) => s.id)).toEqual([
      'profile',
      'catalogue',
      'organizations',
      'roles',
      'live',
      'history',
      'record',
    ]);
    expect(job.steps.every((s) => s.status === 'pending')).toBe(true);
    expect(job).toMatchObject({
      runId: 'r1',
      operation: 'seed',
      requestedBy: 'acc-admin',
      requestedAt: T0,
      updatedAt: T0,
      finishedAt: null,
      project: PROJECT,
      created: EMPTY_CREATED,
    });
    expect(jobStatus(job, T0)).toBe('queued');
  });

  it('answers a repeated request with the job it started', () => {
    const job = started();
    expect(beginJob(job, seed(), T1)).toEqual({ kind: 'repeat', job });
  });

  it('refuses a second job while one is under way, unless it stopped answering', () => {
    const job = stepStarted(started(), 'profile', T0);
    expect(beginJob(job, seed('r2'), T1)).toEqual({ kind: 'busy', job });
    expect(jobStatus(job, T1)).toBe('running');
    expect(jobStatus(job, LATE)).toBe('stalled');
    const resumed = beginJob(job, seed('r2'), LATE);
    expect(resumed.kind).toBe('started');
  });

  it('resumes a failed or stalled seed where it stopped, keeping what it did', () => {
    let job = stepFinished(started(), 'profile', { status: 'done', note: null, count: null }, T1);
    job = stepFailed(stepStarted(job, 'catalogue', T1), 'catalogue', T1);
    expect(jobStatus(job, T1)).toBe('failed');
    expect(job.finishedAt).toBe(T1);
    expect(job.steps[1]?.note).toBe('failed');
    expect(stepFailed(started(), 'profile', T1, 'own_profile').steps[0]?.note).toBe('own_profile');
    // What Jira said goes with the step, when a person must fix it.
    const blocked = stepFailed(started(), 'live', T1, 'required_field', 'Impact is required.');
    expect(blocked.steps.find((s) => s.id === 'live')).toMatchObject({
      note: 'required_field',
      detail: 'Impact is required.',
    });
    expect(job.steps[1]?.detail).toBeNull();
    // A step done in part says what is left for the person, in its detail.
    const partly = stepFinished(
      stepStarted(started(), 'profile', T1),
      'profile',
      { status: 'attention', note: 'not_permitted', count: 1, detail: 'Add it by hand.' },
      T1,
    );
    expect(partly.steps[0]).toMatchObject({ status: 'attention', detail: 'Add it by hand.' });
    const begun = beginJob(job, seed('r2'), LATE);
    expect(begun.kind).toBe('started');
    expect(begun.job.runId).toBe('r2');
    expect(begun.job.finishedAt).toBeNull();
    expect(begun.job.steps.slice(0, 2).map((s) => s.status)).toEqual(['done', 'pending']);
    expect(nextStep(begun.job)).toBe('catalogue');
  });

  it('runs every step again when a finished seed is run twice, keeping what it created', () => {
    const done = { ...finishAll(started()), created: { ...EMPTY_CREATED, organizationIds: ['7'] } };
    expect(jobStatus(done, T1)).toBe('done');
    const again = beginJob(done, seed('r2'), T1);
    expect(again.job.steps.every((s) => s.status === 'pending')).toBe(true);
    expect(again.job.created.organizationIds).toEqual(['7']);
  });

  it('starts over in another project rather than resume in the first one', () => {
    const failed = stepFailed(started(), 'profile', T1);
    const other = { ...PROJECT, key: 'OPS' };
    const begun = beginJob(failed, seed('r2', other), T1);
    expect(begun.job.project).toEqual(other);
    expect(begun.job.steps.every((s) => s.status === 'pending')).toBe(true);
  });

  it('stays in the project whose incidents it created, whatever a later request names', () => {
    const live = { role: 'live', id: '10051', key: 'INC-51', present: true, nonce: 'n-1' } as const;
    const failed = stepFailed(incidentNoted(started(), live, T1), 'history', T1);
    const other = { ...PROJECT, key: 'OPS' };
    const resumed = beginJob(failed, seed('r2', other), LATE);
    expect(resumed.job.project).toEqual(PROJECT);
    expect(resumed.job.created.incidents).toEqual([live]);
    const again = beginJob(finishAll(failed), seed('r3', other), LATE);
    expect(again.job.project).toEqual(PROJECT);
  });

  it('loads afresh after a removal: an incident the removal left belongs to the person now', () => {
    const kept = { role: 'live', id: '10051', key: 'INC-51', present: true, nonce: 'n-1' } as const;
    const loaded = {
      ...finishAll(started()),
      created: { ...EMPTY_CREATED, organizationIds: ['7'] },
    };
    const removal = beginJob(
      loaded,
      { runId: 'r2', operation: 'remove', by: 'acc-admin', project: null },
      T1,
    ).job;
    const intent = { role: 'live', nonce: 'n-1' } as const;
    const removed = {
      ...finishAll(removal),
      created: { ...removal.created, incidents: [kept], intents: [intent] },
    };
    const other = { ...PROJECT, key: 'OPS' };
    const reload = beginJob(removed, seed('r3', other), T1);
    expect(reload.job.created.incidents).toEqual([]);
    // Its creation intent goes too: otherwise the load finds the kept issue by its stamp.
    expect(reload.job.created.intents).toEqual([]);
    expect(openIntent(reload.job, 'live')).toBeNull();
    expect(reload.job.created.organizationIds).toEqual(['7']);
    expect(reload.job.project).toEqual(other);
  });

  it('removes in its own steps, in the project the demo was loaded into', () => {
    const done = finishAll(started());
    const begun = beginJob(
      done,
      { runId: 'r3', operation: 'remove', by: 'acc-b', project: null },
      T1,
    );
    expect(begun.job.steps.map((s) => s.id)).toEqual([
      'issues',
      'records',
      'organizations',
      'catalogue',
      'roles',
    ]);
    expect(begun.job.project).toEqual(PROJECT);
    expect(jobStatus(begun.job, T1)).toBe('removing');
    expect(jobStatus(finishAll(begun.job), T1)).toBe('removed');
  });
});

describe('removing with nothing loaded', () => {
  it('still runs, in no project, so the page can say there was nothing to take away', () => {
    const begun = beginJob(null, { runId: 'r', operation: 'remove', by: 'a', project: null }, T0);
    expect(begun.job.project).toBeNull();
    expect(begun.job.created).toEqual(EMPTY_CREATED);
  });
});

describe('the job’s steps', () => {
  it('goes through the steps in order and finishes with the last', () => {
    let job = started();
    expect(nextStep(job)).toBe('profile');
    job = stepStarted(job, 'profile', T1);
    expect(nextStep(job)).toBe('profile');
    expect(job.steps[0]?.status).toBe('running');
    job = stepFinished(job, 'profile', { status: 'done', note: null, count: null }, T1);
    expect(nextStep(job)).toBe('catalogue');
    expect(job.finishedAt).toBeNull();
    job = finishAll(job);
    expect(nextStep(job)).toBeNull();
    expect(job.finishedAt).toBe(T1);
  });

  it('says a finished seed needs attention when a step left something for a person', () => {
    let job = stepFinished(
      started(),
      'profile',
      { status: 'attention', note: 'not_permitted', count: 0 },
      T1,
    );
    job = finishAll(job);
    expect(jobStatus(job, T1)).toBe('attention');
    expect(job.steps[0]).toEqual({
      id: 'profile',
      status: 'attention',
      note: 'not_permitted',
      count: 0,
      detail: null,
    });
  });

  it('records what a step created', () => {
    const job = stepFinished(
      started(),
      'organizations',
      { status: 'done', note: null, count: 2 },
      T1,
      { organizationIds: ['1', '2'] },
    );
    expect(job.created).toEqual({ ...EMPTY_CREATED, organizationIds: ['1', '2'] });
  });

  it('keeps every intent to create, open until an incident carrying its nonce is noted', () => {
    const first = { role: 'live', nonce: 'n-1' } as const;
    const second = { role: 'live', nonce: 'n-2' } as const;
    const major = { role: 'history_major', nonce: 'n-3' } as const;
    const intended = [first, second, major].reduce(
      (job, intent) => incidentIntended(job, intent, T1),
      started(),
    );
    expect(intended.updatedAt).toBe(T1);
    expect(openIntent(intended, 'live')).toEqual(second);
    expect(openIntent(intended, 'history_minor')).toBeNull();
    const resumed = beginJob(stepFailed(intended, 'profile', T1), seed('r2'), LATE).job;
    expect(resumed.created.intents).toEqual([first, second, major]);
    const live = { role: 'live', id: '10051', key: 'INC-51', present: true, nonce: 'n-2' } as const;
    const noted = incidentNoted(resumed, live, T1);
    expect(openIntent(noted, 'live')).toEqual(first);
    expect(unnotedIntents(noted)).toEqual([first, major]);
    expect(noted.created.intents).toHaveLength(3);
  });

  it('notes an incident as soon as it exists, replacing an earlier one in the same role', () => {
    const live = { role: 'live', id: '10051', key: 'INC-51', present: true, nonce: 'n-1' } as const;
    const major = {
      role: 'history_major',
      id: '10052',
      key: 'INC-52',
      present: true,
      nonce: 'n-2',
    } as const;
    const once = incidentNoted(incidentNoted(started(), live, T1), major, T1);
    const again = incidentNoted(once, { ...live, id: '10053', key: 'INC-53' }, LATE);
    expect(again.created.incidents).toEqual([major, { ...live, id: '10053', key: 'INC-53' }]);
    expect(again.updatedAt).toBe(LATE);
    expect(again.steps).toEqual(once.steps);
  });

  it('has nothing to do before anything was asked', () => {
    expect(jobStatus(null, T0)).toBe('none');
  });
});
