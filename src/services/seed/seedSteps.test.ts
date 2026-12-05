import { DEMO_LABEL } from '@clockwork/shared';
import { describe, expect, it, vi } from 'vitest';
import { beginJob, type SeedJob, type SeedOperation } from '../../domain/seed/job';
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
      steps: [{ id: 'issues', status: 'pending', note: null, count: null }],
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

describe('A step interrupted part-way (F12)', () => {
  it('finds the incident a stopped step created before noting it, instead of creating another', async () => {
    const world = createSeedWorld();
    const live = DEMO_STORY.find((i) => i.role === 'live');
    await world.deps.creator.create({
      projectKey: 'INC',
      issueTypeId: INCIDENTS.issueTypeId,
      summary: live?.summary ?? '',
      description: '',
      labels: [DEMO_LABEL],
    });
    const done = await run(world, job('seed'));
    expect(world.jira.issues.size).toBe(3);
    expect(done?.created.incidents[0]?.key).toBe('INC-51');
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
