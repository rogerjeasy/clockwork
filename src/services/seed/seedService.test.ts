import { describe, expect, it, vi } from 'vitest';
import { DEMO_CATALOGUE, DEMO_PROFILE } from '../../domain/rules/builtin';
import { ValidationError } from '../../platform/errors';
import {
  ADMIN,
  createFakeDemoJira,
  createMemorySeedJobs,
  createRecordingSeedQueue,
  INCIDENTS,
  SEED_NOW,
} from '../../testing/seedFakes';
import { createMemoryProfileStore } from '../../testing/fakes';
import { createMemoryCatalogueStore } from '../../testing/impactFakes';
import { createSeedService } from './seedService';

const KEY = 'a5c1e7f0-0000-4000-8000-000000000001';
const SETUP_VIEW = { generatedAt: SEED_NOW } as never;

function service(
  options: { profile?: typeof DEMO_PROFILE; catalogue?: typeof DEMO_CATALOGUE } = {},
) {
  const jobs = createMemorySeedJobs();
  const queue = createRecordingSeedQueue();
  const jira = createFakeDemoJira();
  const createItsmProject = vi.fn(() => Promise.resolve({ key: 'OPS', id: '10040' }));
  const seed = createSeedService({
    jobs,
    queue,
    incidentProjects: () => Promise.resolve([INCIDENTS]),
    profiles: createMemoryProfileStore(options.profile ?? null),
    catalogue: createMemoryCatalogueStore(options.catalogue ?? null),
    demo: { profile: DEMO_PROFILE, catalogue: DEMO_CATALOGUE },
    jira: jira.jira,
    serviceProjects: { createItsmProject },
    setup: { get: () => Promise.resolve(SETUP_VIEW) },
    now: () => SEED_NOW,
  });
  return { seed, jobs, queue, createItsmProject };
}

describe('SeedService (F12)', () => {
  it('says the demo was never loaded', async () => {
    await expect(service().seed.get()).resolves.toMatchObject({
      status: 'none',
      operation: null,
      steps: [],
      incidents: [],
      people: [],
    });
  });

  it('starts the job in the chosen project and queues its first step', async () => {
    const { seed, queue } = service();
    const view = await seed.start(ADMIN, { projectKey: 'INC', idempotencyKey: KEY });
    expect(view).toMatchObject({
      status: 'queued',
      operation: 'seed',
      requestedBy: ADMIN,
      project: { key: 'INC', name: 'Incidents' },
      people: [{ accountId: ADMIN, displayName: 'Ada Admin' }],
    });
    expect(queue.pushed).toEqual([{ runId: KEY, step: 'profile' }]);
  });

  it('answers a repeated start, and a start while one runs, with the job as it stands', async () => {
    const { seed, queue } = service();
    await seed.start(ADMIN, { projectKey: 'INC', idempotencyKey: KEY });
    await seed.start(ADMIN, { projectKey: 'INC', idempotencyKey: KEY });
    const other = await seed.start(ADMIN, {
      projectKey: 'INC',
      idempotencyKey: 'a5c1e7f0-0000-4000-8000-000000000002',
    });
    expect(other.status).toBe('queued');
    expect(queue.pushed).toHaveLength(1);
  });

  it('refuses a project without an Incident work type, and a site with its own data', async () => {
    await expect(
      service().seed.start(ADMIN, { projectKey: 'HR', idempotencyKey: KEY }),
    ).rejects.toThrow('not a Jira Service Management project');
    const own = { ...DEMO_PROFILE, entities: DEMO_PROFILE.entities.slice(0, 1) };
    await expect(
      service({ profile: own }).seed.start(ADMIN, { projectKey: 'INC', idempotencyKey: KEY }),
    ).rejects.toBeInstanceOf(ValidationError);
    const ownCatalogue = { ...DEMO_CATALOGUE, services: DEMO_CATALOGUE.services.slice(1) };
    await expect(
      service({ catalogue: ownCatalogue }).seed.start(ADMIN, {
        projectKey: 'INC',
        idempotencyKey: KEY,
      }),
    ).rejects.toThrow('its own services and customers');
  });

  it('says before any start when the site’s own data keeps the demo out', async () => {
    expect(await service().seed.get()).not.toHaveProperty('ownData');
    const demo = await service({ profile: DEMO_PROFILE, catalogue: DEMO_CATALOGUE }).seed.get();
    expect(demo).not.toHaveProperty('ownData');
    const own = { ...DEMO_PROFILE, entities: DEMO_PROFILE.entities.slice(0, 1) };
    await expect(service({ profile: own }).seed.get()).resolves.toMatchObject({
      ownData: 'profile',
    });
    const ownCatalogue = { ...DEMO_CATALOGUE, services: DEMO_CATALOGUE.services.slice(1) };
    await expect(service({ catalogue: ownCatalogue }).seed.get()).resolves.toMatchObject({
      ownData: 'catalogue',
    });
  });

  it('fails the first step at once when the queue refuses, so the person can resume', async () => {
    const { seed, queue } = service();
    queue.fails = true;
    const view = await seed.start(ADMIN, { projectKey: 'INC', idempotencyKey: KEY });
    expect(view.status).toBe('failed');
    expect(view.steps[0]).toMatchObject({ id: 'profile', status: 'failed', note: 'failed' });
  });

  it('starts removing the demo', async () => {
    const { seed, queue } = service();
    const view = await seed.remove(ADMIN, { idempotencyKey: KEY });
    expect(view).toMatchObject({ status: 'removing', operation: 'remove', project: null });
    expect(queue.pushed).toEqual([{ runId: KEY, step: 'issues' }]);
  });

  it('refuses a second job when someone else saved one first', async () => {
    const { seed, jobs } = service();
    const save = vi.spyOn(jobs, 'save').mockResolvedValueOnce('conflict');
    await expect(seed.remove(ADMIN, { idempotencyKey: KEY })).rejects.toThrow('same moment');
    expect(save).toHaveBeenCalledTimes(1);
  });
});

describe('SeedService.createIncidentProject (F12)', () => {
  it('creates the project with the caller as its lead, then answers with the Setup page', async () => {
    const { seed, createItsmProject } = service();
    const input = { name: 'Operations', key: 'OPS', idempotencyKey: KEY };
    await expect(seed.createIncidentProject(ADMIN, input)).resolves.toBe(SETUP_VIEW);
    expect(createItsmProject).toHaveBeenCalledWith({
      key: 'OPS',
      name: 'Operations',
      leadAccountId: ADMIN,
    });
  });

  it('answers a retry once the project exists without creating it again', async () => {
    const { seed, createItsmProject } = service();
    await seed.createIncidentProject(ADMIN, { name: 'Incidents', key: 'INC', idempotencyKey: KEY });
    expect(createItsmProject).not.toHaveBeenCalled();
  });
});
