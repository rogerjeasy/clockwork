import { describe, expect, it, vi } from 'vitest';
import { demoMarkOf } from '../../domain/evidence/demo';
import { beginJob, nextStep, type SeedJob, type SeedOperation } from '../../domain/seed/job';
import { DEMO_CATALOGUE } from '../../domain/rules/builtin';
import { UpstreamUnavailable, ValidationError } from '../../platform/errors';
import {
  ADMIN,
  createSeedWorld,
  INCIDENTS,
  SEED_NOW,
  type SeedWorldOptions,
} from '../../testing/seedFakes';
import { createSeedRunner } from './seedRunner';

// What the demo must never take from people, and how it survives a stop part-way (F12, ADR-38).

type World = ReturnType<typeof createSeedWorld>;

async function run(world: World, job: SeedJob) {
  const stored = await world.jobs.current();
  await world.jobs.save(job, stored?.version ?? 0);
  world.queue.pushed.push({ runId: job.runId, step: nextStep(job) ?? 'profile' });
  const runner = createSeedRunner(world.deps);
  for (let event = world.queue.pushed.shift(); event; event = world.queue.pushed.shift()) {
    await runner.run(event).catch(() => undefined);
  }
  return (await world.jobs.current())?.job;
}

function next(operation: SeedOperation, from: SeedJob | undefined, runId = `run-${operation}`) {
  const project = operation === 'seed' ? INCIDENTS : null;
  return beginJob(from ?? null, { runId, operation, by: ADMIN, project }, SEED_NOW).job;
}

const step = (j: SeedJob | undefined, id: string) => j?.steps.find((s) => s.id === id);

async function seeded(options: SeedWorldOptions = {}) {
  const world = createSeedWorld(options);
  return { world, job: await run(world, next('seed', undefined)) };
}

describe('Removing what people worked on in Clockwork (F12, ADR-38)', () => {
  it('leaves an incident on which someone recorded evidence, and says so', async () => {
    const { world, job: loaded } = await seeded();
    const live = loaded?.created.incidents.find((i) => i.role === 'live');
    const chain = world.deps.incidents.chain.bind(world.deps.incidents);
    world.deps.incidents.chain = async (issueId) => {
      const events = await chain(issueId);
      const first = events[0];
      // A judge confirmed a decision on the live incident: their event is in its chain.
      return issueId === live?.id && first ? [...events, { ...first, actor: 'acc-judge' }] : events;
    };
    const after = await run(world, next('remove', loaded));
    expect(step(after, 'issues')).toMatchObject({
      status: 'attention',
      note: 'left_in_jira',
      count: 2,
    });
    expect(world.jira.issues.has(live?.id ?? '')).toBe(true);
    expect(after?.created.incidents.find((i) => i.role === 'live')?.present).toBe(true);
  });
});

describe('An incident Jira created that the job never noted (F12, ADR-38)', () => {
  it('finds it again on resume by its stamp, even without its label, and gives it the demo mark', async () => {
    const { world, job: failed } = await seeded({ failAfterCreate: true });
    expect(step(failed, 'live')?.status).toBe('failed');
    expect(failed?.created.incidents).toEqual([]);
    const issue = world.jira.issues.get('10051');
    if (issue) issue.labels = [];
    const resumed = await run(world, next('seed', failed, 'run-resume'));
    expect(resumed?.created.incidents.find((i) => i.role === 'live')?.key).toBe('INC-51');
    expect(world.jira.issues.size).toBe(3);
    expect(demoMarkOf(await world.incidents.chain('10051'))).not.toBeNull();
  });

  it('is swept by removal when the demo is removed before it is resumed', async () => {
    const { world, job: failed } = await seeded({ failAfterCreate: true });
    const after = await run(world, next('remove', failed));
    expect(step(after, 'issues')).toMatchObject({ status: 'done', count: 1 });
    expect(world.jira.issues.size).toBe(0);
  });

  it('names the field Jira required, rather than failing without a reason', async () => {
    const world = createSeedWorld();
    world.deps.creator.create = () =>
      Promise.reject(
        new ValidationError('Jira would not create the incident: Impact is required.'),
      );
    const failed = await run(world, next('seed', undefined));
    expect(step(failed, 'live')).toMatchObject({
      status: 'failed',
      note: 'required_field',
      detail: 'Jira would not create the incident: Impact is required.',
    });
  });
});

describe('The demo’s organisations (F12, ADR-38)', () => {
  it('lists the organisations it is about to create before it creates them', async () => {
    const world = createSeedWorld();
    const ensure = world.deps.serviceDesk.ensureOrganizations.bind(world.deps.serviceDesk);
    let stops = 1;
    world.deps.serviceDesk.ensureOrganizations = async (names) => {
      const ids = await ensure(names);
      // Jira created them, then the step stopped before it heard back.
      if (stops-- > 0) throw new UpstreamUnavailable(undefined, { retryable: false });
      return ids;
    };
    const failed = await run(world, next('seed', undefined));
    const names = DEMO_CATALOGUE.customers.map((c) => c.name);
    expect(failed?.created.plannedOrganizations).toEqual(names);
    const resumed = await run(world, next('seed', failed, 'run-resume'));
    expect(resumed?.created.organizationIds).toHaveLength(names.length);
    expect(step(resumed, 'organizations')).toMatchObject({ status: 'done', count: names.length });
  });

  it('keeps an organisation with members, another desk or other requests, deleting the rest', async () => {
    const { world, job: loaded } = await seeded();
    const [withMembers, onOtherDesk, , free] = loaded?.created.organizationIds ?? [];
    world.desk.used.set(withMembers ?? '', { members: true, otherDesks: false, requestIds: [] });
    world.desk.used.set(onOtherDesk ?? '', { members: false, otherDesks: true, requestIds: [] });
    const others = [...(loaded?.created.organizationIds ?? [])].slice(2, 3);
    for (const id of others) {
      world.desk.used.set(id, { members: false, otherDesks: false, requestIds: ['10090'] });
    }
    const after = await run(world, next('remove', loaded));
    expect(step(after, 'organizations')).toMatchObject({ status: 'attention', note: 'in_use' });
    expect(after?.created.organizationIds).toEqual([withMembers, onOtherDesk, ...others]);
    expect([...world.desk.orgs.values()]).not.toContain(free);
  });
});

describe('The demo’s catalogue (F12, ADR-38)', () => {
  it('keeps a catalogue someone saved since, even one with the demo’s ids', async () => {
    const { world, job: loaded } = await seeded();
    const stored = await world.deps.catalogue.get();
    const renamed = DEMO_CATALOGUE.services.map((s) => ({ ...s, name: `${s.name} (ours)` }));
    await world.catalogue.save({
      doc: { ...(stored?.catalogue ?? DEMO_CATALOGUE), services: renamed },
      expectedVersion: stored?.version ?? 0,
      by: 'someone',
      at: SEED_NOW,
      reason: null,
      idempotencyKey: 'rename',
      requestHash: 'h',
    });
    const after = await run(world, next('remove', loaded));
    expect(step(after, 'catalogue')).toMatchObject({ status: 'attention', note: 'edited' });
    expect((await world.deps.catalogue.get())?.catalogue.services).toEqual(renamed);
  });
});

describe('The demo’s past decisions (F12, ADR-38)', () => {
  it('records the bases the app wrote as not reviewed by a person', async () => {
    const { world, job: loaded } = await seeded();
    const major = loaded?.created.incidents.find((i) => i.role === 'history_major');
    const chain = JSON.stringify(await world.incidents.chain(major?.id ?? ''));
    expect(chain).toContain('"reviewed":false');
    expect(chain).not.toContain('"reviewed":true');
  });
});

describe('A queue that refuses the next step (F12)', () => {
  it('fails that step at once, so the person can resume without waiting', async () => {
    const world = createSeedWorld();
    const push = world.queue.step.bind(world.queue);
    vi.spyOn(world.queue, 'step').mockImplementation((runId, id) =>
      id === 'organizations' ? Promise.reject(new Error('queue down')) : push(runId, id),
    );
    const done = await run(world, next('seed', undefined));
    expect(step(done, 'catalogue')?.status).toBe('done');
    expect(step(done, 'organizations')).toMatchObject({ status: 'failed', note: 'failed' });
  });
});
