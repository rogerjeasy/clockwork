import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { RoleMapping } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import { BUILTIN_REGIMES, DEMO_CATALOGUE, DEMO_PROFILE } from '../../domain/rules/builtin';
import { createMemoryProfileStore, createMemorySettingStore } from '../../testing/fakes';
import { createMemoryCatalogueStore } from '../../testing/impactFakes';
import {
  ADMIN,
  createFakeDemoJira,
  createSeedWorld,
  INCIDENTS,
  SEED_NOW,
} from '../../testing/seedFakes';
import { ValidationError } from '../../platform/errors';
import { createSetupService } from '../settings/setupService';
import { createSeedRunner } from './seedRunner';
import { createSeedService } from './seedService';

// The Setup page's demo and site views the pages' UI tests and the preview
// render (F12), produced by the real services. Regenerate with
// UPDATE_UI_FIXTURES=1 after an intentional change.

const FILE = fileURLToPath(
  new URL('../../../packages/ui-shared/src/testing/fixtures/seed.json', import.meta.url),
);
const KEY = '7d1c2b3a-0000-4000-8000-000000000001';

type World = ReturnType<typeof createSeedWorld>;

/** What a seed service reads, from one world. */
const serviceDeps = (world: World) => ({
  jobs: world.jobs,
  queue: world.queue,
  incidentProjects: () => Promise.resolve([INCIDENTS]),
  profiles: world.deps.profiles,
  catalogue: world.deps.catalogue,
  demo: { profile: DEMO_PROFILE, catalogue: DEMO_CATALOGUE },
  jira: createFakeDemoJira().jira,
  serviceProjects: { createItsmProject: () => Promise.reject(new Error('unused')) },
  setup: { get: () => Promise.reject(new Error('unused')) },
  now: () => SEED_NOW,
});

function service(world: World) {
  return createSeedService(serviceDeps(world));
}

/** Runs queued steps; `limit` stops part-way, as the page sees a job under way. */
async function drain(world: World, limit = Infinity) {
  const runner = createSeedRunner(world.deps);
  for (let n = 0; n < limit; n += 1) {
    const event = world.queue.pushed.shift();
    if (!event) return;
    await runner.run(event);
  }
}

async function seedViews() {
  const fresh = createSeedWorld();
  const none = await service(fresh).get();
  const queued = await service(fresh).start(ADMIN, { projectKey: 'INC', idempotencyKey: KEY });
  await drain(fresh, 4);
  const running = await service(fresh).get();
  await drain(fresh);
  const done = await service(fresh).get();
  await service(fresh).remove(ADMIN, { idempotencyKey: KEY.replace(/1$/, '2') });
  await drain(fresh);
  const removed = await service(fresh).get();

  const limited = createSeedWorld({ noDesk: true, confluence: 'not_connected' });
  await service(limited).start(ADMIN, { projectKey: 'INC', idempotencyKey: KEY });
  await drain(limited);
  const attention = await service(limited).get();

  const stopped = createSeedWorld();
  // The project asks for fields the demo cannot fill: the page says which, in Jira's words.
  stopped.deps.creator.create = () =>
    Promise.reject(new ValidationError('Impact is required. Urgency is required.'));
  await service(stopped).start(ADMIN, { projectKey: 'INC', idempotencyKey: KEY });
  await drain(stopped);
  const failed = await service(stopped).get();

  // A site with its own entity profile: the demo says so before anyone starts it.
  const owned = createSeedWorld();
  const own = { ...DEMO_PROFILE, entities: DEMO_PROFILE.entities.slice(0, 1) };
  const ownProfile = await createSeedService({
    ...serviceDeps(owned),
    profiles: createMemoryProfileStore(own),
  }).get();
  return { none, queued, running, done, attention, failed, removed, ownProfile };
}

async function setupViews() {
  const setup = (projects: () => Promise<(typeof INCIDENTS)[]>) =>
    createSetupService({
      profiles: createMemoryProfileStore(null),
      mapping: createMemorySettingStore<RoleMapping>(null),
      catalogue: createMemoryCatalogueStore(null),
      regimes: BUILTIN_REGIMES,
      now: () => SEED_NOW,
      incidentProjects: projects,
    }).get();
  return {
    noProject: await setup(() => Promise.resolve([])),
    project: await setup(() => Promise.resolve([INCIDENTS])),
    unavailable: await setup(() => Promise.reject(new Error('Jira is down'))),
  };
}

describe('UI seed fixtures', () => {
  it('match what the services produce', async () => {
    const generated = `${JSON.stringify({ seed: await seedViews(), setup: await setupViews() }, null, 2)}\n`;
    if (process.env['UPDATE_UI_FIXTURES'] === '1') writeFileSync(FILE, generated);
    expect(readFileSync(FILE, 'utf8')).toBe(generated);
  });
});
