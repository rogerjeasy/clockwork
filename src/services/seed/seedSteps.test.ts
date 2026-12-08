import { CLOCKWORK_LABELS } from '@clockwork/shared';
import { describe, expect, it, vi } from 'vitest';
import { beginJob, unnotedIntents, type SeedJob, type SeedOperation } from '../../domain/seed/job';
import { DEMO_CATALOGUE, DEMO_STORY } from '../../domain/rules/builtin';
import { RateLimited, UpstreamUnavailable } from '../../platform/errors';
import {
  ADMIN,
  createSeedWorld,
  INCIDENTS,
  SEED_NOW,
  type SeedWorldOptions,
} from '../../testing/seedFakes';
import { createSeedRunner } from './seedRunner';

// The demo's steps where Jira, Confluence or another writer gets in the way (F12).

type World = ReturnType<typeof createSeedWorld>;

async function run(world: World, job: SeedJob) {
  const stored = await world.jobs.current();
  await world.jobs.save(job, stored?.version ?? 0);
  world.queue.pushed.push({ runId: job.runId, step: job.steps[0]?.id ?? 'profile' });
  const runner = createSeedRunner(world.deps);
  for (let event = world.queue.pushed.shift(); event; event = world.queue.pushed.shift()) {
    await runner.run(event).catch(() => undefined);
  }
  return (await world.jobs.current())?.job;
}

function job(operation: SeedOperation, project = operation === 'seed' ? INCIDENTS : null) {
  return beginJob(null, { runId: `run-${operation}`, operation, by: ADMIN, project }, SEED_NOW).job;
}

const step = (j: SeedJob | undefined, id: string) => j?.steps.find((s) => s.id === id);

async function seeded(options: SeedWorldOptions = {}) {
  const world = createSeedWorld(options);
  return { world, job: await run(world, job('seed')) };
}

describe('Seed steps when something gets in the way (F12)', () => {
  it('says when Jira will not let the app read the service desk or create organisations', async () => {
    const desk = await seeded({ forbidden: 'desk' });
    expect(step(desk.job, 'organizations')).toMatchObject({ note: 'not_permitted', count: 0 });
    const create = await seeded({ forbidden: 'create' });
    expect(step(create.job, 'organizations')).toMatchObject({ note: 'not_permitted' });
    const link = await seeded({ forbidden: 'addToDesk' });
    expect(step(link.job, 'organizations')).toMatchObject({ status: 'attention' });
  });

  // On 8 Dec 2026 a live incident showed Organizations: None. The step said
  // Done because it swallowed every failure; now it names what is left to do.
  it('names the customer on the live incident, or says what a person must do instead', async () => {
    const named = await seeded();
    const live = named.job?.created.incidents.find((i) => i.role === 'live');
    expect(named.world.desk.onIssue.get(live?.key ?? '')).toHaveLength(1);
    expect(step(named.job, 'live')).toMatchObject({ status: 'done', detail: null });

    for (const issueField of ['refused', 'missing'] as const) {
      const { job: done } = await seeded({ issueField });
      const key = done?.created.incidents.find((i) => i.role === 'live')?.key ?? '';
      expect(step(done, 'live')).toMatchObject({
        status: 'attention',
        note: 'not_permitted',
        detail: expect.stringContaining(`Acme Ltd to the Organizations field of ${key}`) as unknown,
      });
    }
  });

  it('leaves the live step to run again when Jira is down while naming the customer', async () => {
    const { job: done } = await seeded({ issueField: 'unavailable' });
    expect(step(done, 'live')?.status).toBe('running');
  });

  it('stops at a site’s own catalogue', async () => {
    const own = { ...DEMO_CATALOGUE, services: DEMO_CATALOGUE.services.slice(1) };
    const { job: done } = await seeded({ catalogue: own });
    expect(step(done, 'catalogue')).toMatchObject({ status: 'failed', note: 'own_catalogue' });
  });

  it('reuses a demo catalogue already in place, and says another writer got there first', async () => {
    const { job: done } = await seeded({ catalogue: DEMO_CATALOGUE });
    expect(step(done, 'catalogue')).toMatchObject({ status: 'skipped', note: 'reused' });
    const world = createSeedWorld();
    world.catalogue.conflictNext();
    const busy = await run(world, job('seed'));
    expect(step(busy, 'catalogue')?.status).toBe('running');
  });

  it('says the roles wait for a person on a site with no Administrators project role', async () => {
    const world = createSeedWorld();
    world.deps.directory.projectRoles = () => Promise.resolve([]);
    const done = await run(world, job('seed'));
    expect(step(done, 'roles')).toMatchObject({ status: 'attention', note: 'no_admin_role' });
  });

  it('fails a step that needs a project when the job has none', async () => {
    const world = createSeedWorld();
    const done = await run(world, job('seed', null));
    expect(step(done, 'organizations')).toMatchObject({ status: 'failed', note: 'failed' });
  });

  it('gives up on an incident whose evidence never settles, failing the step', async () => {
    const world = createSeedWorld();
    world.incidents.conflictNext(1000);
    const done = await run(world, job('seed'));
    expect(step(done, 'live')).toMatchObject({ status: 'failed' });
  });

  it('fails a step it does not know, rather than guess', async () => {
    const world = createSeedWorld();
    const odd = {
      ...job('seed'),
      steps: [{ id: 'issues', status: 'pending', note: null, count: null, detail: null }],
    } as const;
    const done = await run(world, odd);
    expect(done?.steps[0]?.status).toBe('failed');
  });
});

describe('Removing the demo when something gets in the way (F12)', () => {
  it('leaves record pages Confluence would not remove, and organisations Jira would not delete', async () => {
    const { world, job: loaded } = await seeded({ forbidden: 'delete' });
    const live = loaded?.created.incidents[0];
    await world.recordState.saveIncident(live?.id ?? '', {
      issueKey: live?.key ?? '',
      pageId: 'page-1',
      pageVersion: 1,
      url: null,
      syncedSeq: 1,
      syncedAt: SEED_NOW,
      attached: [],
      commented: false,
    });
    world.deps.confluence.removePage = () =>
      Promise.reject(new UpstreamUnavailable(undefined, { retryable: false }));
    const stored = await world.jobs.current();
    const removing = beginJob(
      stored?.job ?? null,
      { runId: 'run-remove', operation: 'remove', by: ADMIN, project: null },
      SEED_NOW,
    ).job;
    const done = await run(world, removing);
    expect(step(done, 'records')).toMatchObject({ status: 'attention', note: 'not_connected' });
    expect(step(done, 'organizations')).toMatchObject({
      status: 'attention',
      note: 'not_permitted',
    });
    expect(done?.created.organizationIds).toHaveLength(DEMO_CATALOGUE.customers.length);
  });

  it('skips incidents already removed when removing again', async () => {
    const { world, job: loaded } = await seeded();
    const removing = (runId: string, from: SeedJob | undefined) =>
      beginJob(from ?? null, { runId, operation: 'remove', by: ADMIN, project: null }, SEED_NOW)
        .job;
    const first = await run(world, removing('r1', loaded));
    const again = await run(world, removing('r2', first));
    expect(step(again, 'issues')).toMatchObject({ status: 'skipped', count: 0 });
  });
});

describe('Removing incidents people worked on (F12, ADR-38)', () => {
  const removing = (from: SeedJob | undefined) =>
    beginJob(
      from ?? null,
      { runId: 'run-remove', operation: 'remove', by: ADMIN, project: null },
      SEED_NOW,
    ).job;

  it('leaves an incident people edited, one with sub-tasks and one whose stamp was changed, and says so', async () => {
    const { world, job: loaded } = await seeded();
    const [live, major, minor] = (loaded?.created.incidents ?? []).map((i) =>
      world.jira.issues.get(i.id),
    );
    if (!live || !major || !minor) throw new Error('expected three incidents');
    live.changedByPeople = true;
    major.subtasks = 1;
    minor.stamp = minor.stamp && { ...minor.stamp, nonce: 'someone-else' };
    const after = await run(world, removing(loaded));
    expect(step(after, 'issues')).toMatchObject({
      status: 'attention',
      note: 'left_in_jira',
      count: 0,
    });
    expect(world.jira.issues.size).toBe(3);
    expect(after?.created.incidents.every((i) => i.present)).toBe(true);
  });

  it('leaves an incident that gained sub-tasks after it was read, and one the app may not read', async () => {
    const { world, job: loaded } = await seeded();
    const [live, major] = loaded?.created.incidents ?? [];
    const issue = world.jira.issues.get(live?.id ?? '');
    if (issue) issue.subtasks = 1;
    const inspect = world.deps.demoIssues.inspect.bind(world.deps.demoIssues);
    world.deps.demoIssues.inspect = async (id) => {
      if (id === major?.id) return 'not_permitted';
      const state = await inspect(id);
      return typeof state === 'string' ? state : { ...state, subtasks: 0 };
    };
    const after = await run(world, removing(loaded));
    expect(step(after, 'issues')).toMatchObject({ note: 'not_permitted', count: 1 });
    expect(after?.created.incidents.map((i) => i.present)).toEqual([true, true, false]);
  });
});

describe('A step interrupted part-way (F12)', () => {
  /** Runs a seed whose first note of a new incident loses to another delivery, then delivers again. */
  async function interruptedAtNote(world: World, meanwhile: () => void = () => undefined) {
    const save = world.jobs.save.bind(world.jobs);
    let stopped = false;
    vi.spyOn(world.jobs, 'save').mockImplementation((saved, version) => {
      const noting = saved.created.incidents.length > 0 && !stopped;
      if (noting) {
        stopped = true;
        meanwhile();
      }
      // Another delivery moved the job on just as the step noted its new incident.
      return noting ? Promise.resolve('conflict') : save(saved, version);
    });
    const interrupted = await run(world, job('seed'));
    expect(step(interrupted, 'live')?.status).toBe('running');
    expect(interrupted?.created.incidents).toEqual([]);
    expect(interrupted?.created.intents.at(-1)?.role).toBe('live');
    world.queue.pushed.push({ runId: 'run-seed', step: 'live' });
    const runner = createSeedRunner(world.deps);
    for (let event = world.queue.pushed.shift(); event; event = world.queue.pushed.shift()) {
      await runner.run(event);
    }
    return (await world.jobs.current())?.job;
  }

  it('finds the incident a stopped step had Jira create, by the stamp of its saved intent', async () => {
    const world = createSeedWorld();
    const done = await interruptedAtNote(world);
    expect(done?.created.incidents.map((i) => i.key)).toEqual(['INC-51', 'INC-52', 'INC-53']);
    expect(done && unnotedIntents(done)).toEqual([]);
    expect(world.jira.issues.get('10051')?.stamp).toMatchObject({
      seedRunId: 'run-seed',
      story: 'northwind',
      role: 'live',
    });
    expect(world.jira.issues.size).toBe(3);
  });

  it('never takes a person’s issue that copied the stamp in the meantime, only the app’s', async () => {
    const world = createSeedWorld();
    const summary = DEMO_STORY.find((i) => i.role === 'live')?.summary ?? '';
    let copied = '';
    const done = await interruptedAtNote(world, () => {
      const stamp = world.jira.issues.get('10051')?.stamp ?? null;
      copied = world.jira.planted({ summary, labels: [CLOCKWORK_LABELS.demo], stamp }).id;
    });
    const ids = done?.created.incidents.map((i) => i.id);
    expect(ids).not.toContain(copied);
    expect(ids).toContain('10051');
    expect(world.jira.issues.size).toBe(4);
  });

  it('never takes over or deletes an issue someone labelled to look like the demo’s', async () => {
    const world = createSeedWorld();
    const summary = DEMO_STORY.find((i) => i.role === 'live')?.summary ?? '';
    const lookalike = world.jira.planted({
      summary,
      labels: [CLOCKWORK_LABELS.demo],
      changedByPeople: false,
    });
    const loaded = await run(world, job('seed'));
    expect(loaded?.created.incidents.map((i) => i.id)).not.toContain(lookalike.id);
    expect(world.jira.issues.size).toBe(4);
    const removing = beginJob(
      loaded ?? null,
      { runId: 'run-remove', operation: 'remove', by: ADMIN, project: null },
      SEED_NOW,
    ).job;
    const after = await run(world, removing);
    expect(step(after, 'issues')).toMatchObject({ status: 'done', count: 3 });
    expect([...world.jira.issues.keys()]).toEqual([lookalike.id]);
  });

  it('never adopts a lookalike carrying the stamp of a demo incident already removed', async () => {
    const { world, job: loaded } = await seeded();
    const live = loaded?.created.incidents.find((i) => i.role === 'live');
    const stamp = world.jira.issues.get(live?.id ?? '')?.stamp ?? null;
    const removing = (from: SeedJob | undefined) =>
      beginJob(
        from ?? null,
        { runId: 'run-remove', operation: 'remove', by: ADMIN, project: null },
        SEED_NOW,
      ).job;
    const removed = await run(world, removing(loaded));
    const summary = DEMO_STORY.find((i) => i.role === 'live')?.summary ?? '';
    const lookalike = world.jira.planted({ summary, labels: [CLOCKWORK_LABELS.demo], stamp });
    const again = beginJob(
      removed ?? null,
      { runId: 'run-again', operation: 'seed', by: ADMIN, project: INCIDENTS },
      SEED_NOW,
    ).job;
    const reloaded = await run(world, again);
    expect(reloaded?.created.incidents.map((i) => i.id)).not.toContain(lookalike.id);
    expect(world.jira.issues.has(lookalike.id)).toBe(true);
  });

  it('leaves a step to the platform when Confluence is busy, and fails one Jira breaks', async () => {
    const world = createSeedWorld();
    world.deps.recordSpace.grantAccess = () => Promise.reject(new RateLimited());
    const busy = await run(world, job('seed'));
    expect(step(busy, 'record')?.status).toBe('running');
    const broken = createSeedWorld();
    broken.deps.profiles.current = () => Promise.reject(new Error('unreadable'));
    expect(step(await run(broken, job('seed')), 'profile')).toMatchObject({ note: 'failed' });
  });

  it('stops when someone else moved the job on between its reads and writes', async () => {
    for (const at of [1, 2]) {
      const world = createSeedWorld();
      const save = world.jobs.save.bind(world.jobs);
      let calls = 0;
      vi.spyOn(world.jobs, 'save').mockImplementation((saved, version) => {
        calls += 1;
        // The first save is the job itself; then the step starts, then it finishes.
        return calls === at + 1 ? Promise.resolve('conflict') : save(saved, version);
      });
      const done = await run(world, job('seed'));
      expect(done?.steps[0]?.status).toBe(at === 1 ? 'pending' : 'running');
    }
  });
});
