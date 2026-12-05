import { describe, expect, it } from 'vitest';
import { UpstreamUnavailable } from '../../platform/errors';
import { CALLER, drillWorld, startInput } from '../../testing/drillWorld';
import { MAX_RESTARTS } from './drillWatchdog';

// The tick's watchdog (ADR-39): restarts broken beat chains, up to a cap, and
// finishes or closes starts left half-way.

describe('drill watchdog', () => {
  it('restarts only running drills whose last beat is stale', async () => {
    const world = drillWorld();
    await world.service.start(startInput, CALLER);
    world.clock.set('2026-11-14T01:01:00.000Z');
    await world.service.start(
      { ...startInput, idempotencyKey: '7a0e3a8e-2f6b-4f61-9d1e-333333333333' },
      CALLER,
    );
    world.clock.set('2026-11-14T01:02:30.000Z');
    const pushed = world.queue.pushed.length;
    await expect(world.watchdog.restartStale()).resolves.toMatchObject({ restarted: 1 });
    expect(world.queue.pushed.slice(pushed)).toEqual([
      { drillId: 'drill-1', beat: 1, delaySeconds: 0 },
    ]);
  });

  it('stops restarting a drill after its cap, and says which', async () => {
    const world = drillWorld();
    await world.service.start(startInput, CALLER);
    for (let run = 0; run < MAX_RESTARTS; run += 1) {
      world.clock.set(
        new Date(Date.parse('2026-11-14T01:05:00.000Z') + run * 300_000).toISOString(),
      );
      await world.watchdog.restartStale();
    }
    world.clock.set('2026-11-14T03:00:00.000Z');
    await expect(world.watchdog.restartStale()).resolves.toMatchObject({
      restarted: 0,
      exhausted: ['INC-900'],
    });
  });

  it('finishes a start whose caller went away after Jira created the incident', async () => {
    const world = drillWorld();
    world.jiraGetIssue.mockRejectedValueOnce(new UpstreamUnavailable());
    await expect(world.service.start(startInput, CALLER)).rejects.toBeInstanceOf(
      UpstreamUnavailable,
    );
    world.clock.set('2026-11-14T01:03:00.000Z');
    await expect(world.watchdog.restartStale()).resolves.toMatchObject({ adopted: 1 });
    expect(await world.drills.get('drill-1')).toMatchObject({ status: 'running' });
    expect(
      world.incidents.applied.filter((event) => event.change.kind === 'drill_started'),
    ).toHaveLength(1);
    expect(world.queue.pushed).toEqual([{ drillId: 'drill-1', beat: 1, delaySeconds: 15 }]);
  });

  it('adopts an incident whose creation answer was lost', async () => {
    const world = drillWorld();
    const create = world.creator.create.bind(world.creator);
    world.creator.create = async (input) => {
      await create(input);
      throw new UpstreamUnavailable();
    };
    await expect(world.service.start(startInput, CALLER)).rejects.toBeInstanceOf(
      UpstreamUnavailable,
    );
    world.clock.set('2026-11-14T01:03:00.000Z');
    await expect(world.watchdog.restartStale()).resolves.toMatchObject({ adopted: 1 });
    expect(await world.drills.get('drill-1')).toMatchObject({
      status: 'running',
      issue: { key: 'INC-900' },
    });
  });

  it('closes a start Jira never created an incident for, once its lease ran out', async () => {
    const world = drillWorld();
    world.creator.create = () => Promise.reject(new UpstreamUnavailable());
    await expect(world.service.start(startInput, CALLER)).rejects.toBeInstanceOf(
      UpstreamUnavailable,
    );
    world.clock.set('2026-11-14T01:01:30.000Z');
    // Not stale yet: the start may still be under way.
    await expect(world.watchdog.restartStale()).resolves.toMatchObject({ abandoned: 0 });
    world.clock.set('2026-11-14T01:03:00.000Z');
    await expect(world.watchdog.restartStale()).resolves.toMatchObject({ abandoned: 1 });
    expect(await world.drills.get('drill-1')).toMatchObject({ status: 'ended', issue: null });
  });

  it('leaves a start alone while someone holds its lease', async () => {
    const world = drillWorld();
    world.creator.create = () => Promise.reject(new UpstreamUnavailable());
    await expect(world.service.start(startInput, CALLER)).rejects.toBeInstanceOf(
      UpstreamUnavailable,
    );
    // A later attempt renewed the lease just now.
    world.clock.set('2026-11-14T01:02:50.000Z');
    await world.drills.leaseStart(
      'drill-1',
      '2026-11-14T01:02:50.000Z',
      '2026-11-14T01:00:51.000Z',
    );
    world.clock.set('2026-11-14T01:03:00.000Z');
    await expect(world.watchdog.restartStale()).resolves.toMatchObject({
      adopted: 0,
      abandoned: 0,
    });
  });

  it('reports a drill it could not look after, and goes on with the others', async () => {
    const world = drillWorld();
    world.jiraGetIssue.mockRejectedValue(new UpstreamUnavailable());
    await expect(world.service.start(startInput, CALLER)).rejects.toBeInstanceOf(
      UpstreamUnavailable,
    );
    world.clock.set('2026-11-14T01:03:00.000Z');
    const report = await world.watchdog.restartStale();
    expect(report.failures).toEqual([
      { drillId: 'drill-1', error: expect.any(UpstreamUnavailable) },
    ]);
  });
});
