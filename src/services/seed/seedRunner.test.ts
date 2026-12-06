import { CLOCKWORK_LABELS, type RoleMapping } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import { demoMarkOf } from '../../domain/evidence/demo';
import { beginJob, type SeedOperation } from '../../domain/seed/job';
import { DEMO_CATALOGUE, DEMO_PROFILE } from '../../domain/rules/builtin';
import { RateLimited, UpstreamUnavailable } from '../../platform/errors';
import type { LogFields } from '../../platform/logger';
import {
  ADMIN,
  APP,
  createSeedWorld,
  INCIDENTS,
  SEED_NOW,
  type SeedWorldOptions,
} from '../../testing/seedFakes';
import { createSeedRunner } from './seedRunner';

type World = ReturnType<typeof createSeedWorld>;

async function startJob(world: World, operation: SeedOperation, runId = `run-${operation}`) {
  const stored = await world.jobs.current();
  const project = operation === 'seed' ? INCIDENTS : null;
  const { job } = beginJob(stored?.job ?? null, { runId, operation, by: ADMIN, project }, SEED_NOW);
  await world.jobs.save(job, stored?.version ?? 0);
  world.queue.pushed.push({ runId, step: job.steps[0]?.id ?? 'profile' });
}

/** Delivers queued steps until none is left, as the platform would. */
async function drain(world: World) {
  const runner = createSeedRunner(world.deps);
  for (let event = world.queue.pushed.shift(); event; event = world.queue.pushed.shift()) {
    await runner.run(event);
  }
  return (await world.jobs.current())?.job;
}

async function seeded(options: SeedWorldOptions = {}) {
  const world = createSeedWorld(options);
  await startJob(world, 'seed');
  return { world, job: await drain(world) };
}

const kinds = async (world: World, issueId: string) =>
  (await world.incidents.chain(issueId)).map((e) => e.type);

describe('SeedRunner: loading the Northwind demo (F12)', () => {
  it('loads the whole demo on a fresh site, one step per delivery', async () => {
    const { world, job } = await seeded();
    expect(job?.steps.map((s) => [s.id, s.status])).toEqual([
      ['profile', 'done'],
      ['catalogue', 'done'],
      ['organizations', 'done'],
      ['roles', 'done'],
      ['live', 'done'],
      ['history', 'done'],
      ['record', 'done'],
    ]);
    expect(job?.finishedAt).toBe(SEED_NOW);
    expect((await world.deps.profiles.current())?.doc).toEqual(DEMO_PROFILE);
    const catalogue = await world.deps.catalogue.get();
    expect(catalogue?.catalogue.customers.every((c) => c.orgId !== null)).toBe(true);
    expect(job?.created.organizationIds).toHaveLength(DEMO_CATALOGUE.customers.length);
    expect(world.desk.onDesk.size).toBe(DEMO_CATALOGUE.customers.length);
    expect(job?.created.incidents.map((i) => i.role)).toEqual([
      'live',
      'history_major',
      'history_minor',
    ]);
    expect(world.granted).toEqual([ADMIN]);
    expect(world.queued).toHaveLength(3);
  });

  it('labels every incident it creates and opens each chain with the demo mark, by the app', async () => {
    const { world, job } = await seeded();
    for (const incident of job?.created.incidents ?? []) {
      expect(world.jira.issues.get(incident.id)?.labels).toEqual([CLOCKWORK_LABELS.demo]);
      const chain = await world.incidents.chain(incident.id);
      expect(chain[0]?.type).toBe('demo.marked');
      expect(chain.every((e) => e.actor === APP)).toBe(true);
      expect(demoMarkOf(chain)).toMatchObject({ requestedBy: ADMIN, role: incident.role });
    }
  });

  it('records the live incident’s services and names the customer, leaving every decision to a person', async () => {
    const { world, job } = await seeded();
    const live = job?.created.incidents.find((i) => i.role === 'live');
    expect(await kinds(world, live?.id ?? '')).toEqual(['demo.marked', 'impact.services_set']);
    expect(world.desk.onIssue.get(live?.key ?? '')).toHaveLength(1);
  });

  it('decides and files the past major incident, then resolves both past ones', async () => {
    const { world, job } = await seeded();
    const [major, minor] = (job?.created.incidents ?? []).slice(1);
    const majorKinds = await kinds(world, major?.id ?? '');
    expect(majorKinds.filter((k) => k === 'obligation.submitted')).toHaveLength(3);
    expect(majorKinds).toContain('decision.recorded');
    expect(await kinds(world, minor?.id ?? '')).not.toContain('obligation.submitted');
    expect(world.jira.issues.get(major?.id ?? '')?.resolvedAt).toBe(SEED_NOW);
  });

  it('maps the roles with no stand-in to the project’s administrators, only where unmapped', async () => {
    const legal = { kind: 'group', groupId: 'g-legal', name: 'company-legal' } as const;
    const mapping: RoleMapping = { schemaVersion: 1, roles: { auditor: [legal] } };
    const { world, job } = await seeded({ mapping });
    const saved = (await world.roleMapping.current())?.doc.roles;
    expect(saved?.auditor).toEqual([legal]);
    expect(saved?.account).toEqual([
      { kind: 'project_role', roleId: 10002, name: 'Administrators' },
    ]);
    expect(saved?.executive).toHaveLength(1);
    expect(job?.created.rolesVersion).toBe(1);
  });

  it('is safe to run twice: nothing new is created or recorded', async () => {
    const { world } = await seeded();
    const before = world.incidents.applied.length;
    await startJob(world, 'seed', 'run-again');
    const again = await drain(world);
    expect(world.jira.issues.size).toBe(3);
    expect(world.incidents.applied).toHaveLength(before);
    expect(again?.steps.find((s) => s.id === 'profile')?.note).toBe('reused');
    expect(again?.steps.find((s) => s.id === 'roles')?.note).toBe('already_mapped');
  });

  it('ignores a delivery for another run or for a step already done', async () => {
    const { world } = await seeded();
    const runner = createSeedRunner(world.deps);
    await expect(runner.run({ runId: 'run-seed', step: 'live' })).resolves.toBe('stale');
    await expect(runner.run({ runId: 'other', step: 'profile' })).resolves.toBe('stale');
  });

  it('stops at a site’s own profile and says why', async () => {
    const own = { ...DEMO_PROFILE, entities: DEMO_PROFILE.entities.slice(0, 1) };
    const { job } = await seeded({ profile: own });
    expect(job?.steps[0]).toMatchObject({ status: 'failed', note: 'own_profile' });
    expect(job?.steps[1]?.status).toBe('pending');
  });

  it('leaves an outage for the platform to deliver again, then carries on', async () => {
    const world = createSeedWorld();
    await startJob(world, 'seed');
    const flaky = { ...world.deps.directory };
    let fails = 1;
    world.deps.directory.projectRoles = () => {
      if (fails-- > 0) return Promise.reject(new RateLimited());
      return flaky.projectRoles();
    };
    const runner = createSeedRunner(world.deps);
    const delivered: string[] = [];
    for (let event = world.queue.pushed.shift(); event; event = world.queue.pushed.shift()) {
      delivered.push(event.step);
      await runner.run(event).catch(() => world.queue.pushed.unshift(event));
    }
    expect(delivered.filter((s) => s === 'roles')).toHaveLength(2);
    expect((await world.jobs.current())?.job.steps.every((s) => s.status === 'done')).toBe(true);
  });

  it('logs why a step failed, by name and status only, so the cause can be found', async () => {
    const world = createSeedWorld();
    await startJob(world, 'seed');
    world.deps.directory.projectRoles = () =>
      Promise.reject(new UpstreamUnavailable('Jira said no', { retryable: false, status: 400 }));
    const warnings: { event: string; fields: LogFields | undefined }[] = [];
    const runner = createSeedRunner(world.deps, {
      warn: (event, fields) => warnings.push({ event, fields }),
    });
    for (let event = world.queue.pushed.shift(); event; event = world.queue.pushed.shift()) {
      await runner.run(event);
    }
    expect(warnings).toEqual([
      {
        event: 'seed.step_error',
        fields: {
          component: 'seed',
          step: 'roles',
          outcome: 'failed',
          errorCode: 'UPSTREAM_UNAVAILABLE',
          errorName: 'UpstreamUnavailable',
          status: 400,
        },
      },
    ]);
  });

  it('does not log a refusal the page already explains', async () => {
    const own = { ...DEMO_PROFILE, entities: DEMO_PROFILE.entities.slice(0, 1) };
    const world = createSeedWorld({ profile: own });
    await startJob(world, 'seed');
    const warnings: string[] = [];
    const runner = createSeedRunner(world.deps, { warn: (event) => warnings.push(event) });
    for (let event = world.queue.pushed.shift(); event; event = world.queue.pushed.shift()) {
      await runner.run(event);
    }
    expect(warnings).toEqual([]);
  });

  it('says what a person must do when the project has no service desk or Confluence is not connected', async () => {
    const { job } = await seeded({ noDesk: true, confluence: 'not_connected', unresolvable: true });
    const step = (id: string) => job?.steps.find((s) => s.id === id);
    expect(step('organizations')).toMatchObject({ status: 'attention', note: 'no_service_desk' });
    expect(step('history')).toMatchObject({ status: 'attention', note: 'not_resolved' });
    expect(step('record')).toMatchObject({ status: 'attention', note: 'not_connected' });
  });
});

describe('SeedRunner: removing the demo (F12)', () => {
  async function removed(world: World) {
    await startJob(world, 'remove');
    return drain(world);
  }

  it('takes away what the demo made and Clockwork may remove', async () => {
    const { world, job } = await seeded();
    const live = job?.created.incidents[0];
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
    const after = await removed(world);
    expect(after?.steps.map((s) => [s.id, s.status])).toEqual([
      ['issues', 'done'],
      ['records', 'done'],
      ['organizations', 'done'],
      ['catalogue', 'done'],
      ['roles', 'done'],
    ]);
    expect(world.jira.issues.size).toBe(0);
    expect(world.removedPages).toEqual(['page-1']);
    expect(world.desk.orgs.size).toBe(0);
    expect((await world.deps.catalogue.get())?.catalogue.services).toEqual([]);
    expect((await world.roleMapping.current())?.doc).toEqual({ schemaVersion: 1, roles: {} });
    expect(after?.created.incidents.every((i) => !i.present)).toBe(true);
    // The profile is a hash-chained history incidents may point to: it stays.
    expect((await world.deps.profiles.current())?.doc).toEqual(DEMO_PROFILE);
  });

  it('keeps what someone took over since: an unlabelled incident, an edited catalogue or mapping', async () => {
    const { world, job } = await seeded();
    const live = job?.created.incidents[0];
    const issue = world.jira.issues.get(live?.id ?? '');
    // Taking the label off is a person's change in Jira's history.
    if (issue) Object.assign(issue, { labels: [], changedByPeople: true });
    const catalogue = await world.deps.catalogue.get();
    await world.catalogue.save({
      doc: { ...DEMO_CATALOGUE, services: DEMO_CATALOGUE.services.slice(1) },
      expectedVersion: catalogue?.version ?? 0,
      by: 'someone',
      at: SEED_NOW,
      reason: null,
      idempotencyKey: 'edit-catalogue',
      requestHash: 'h1',
    });
    const mapping = await world.roleMapping.current();
    await world.roleMapping.save({
      doc: { schemaVersion: 1, roles: {} },
      expectedVersion: mapping?.version ?? 0,
      by: 'someone',
      at: SEED_NOW,
      reason: null,
      idempotencyKey: 'edit-roles',
      requestHash: 'h2',
    });
    const after = await removed(world);
    const step = (id: string) => after?.steps.find((s) => s.id === id);
    expect(step('issues')).toMatchObject({ status: 'attention', note: 'left_in_jira', count: 2 });
    expect(step('catalogue')).toMatchObject({ status: 'attention', note: 'edited' });
    expect(step('roles')).toMatchObject({ status: 'attention', note: 'edited' });
    expect(world.jira.issues.has(live?.id ?? '')).toBe(true);
  });

  it('says when Jira refuses to delete, and finds nothing to remove on a site that never loaded it', async () => {
    const { world } = await seeded({ refuse: 'delete' });
    const after = await removed(world);
    expect(after?.steps[0]).toMatchObject({ status: 'attention', note: 'not_permitted' });
    const fresh = createSeedWorld();
    const none = await removed(fresh);
    expect(none?.steps.every((s) => s.status === 'skipped')).toBe(true);
  });
});
