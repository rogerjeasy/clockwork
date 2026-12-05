import { describe, expect, it } from 'vitest';
import { UpstreamUnavailable, ValidationError } from '../../platform/errors';
import { CALLER, COMPLIANCE, drillWorld, startInput } from '../../testing/drillWorld';

// A start that fails half-way must never leave a second incident, nor one that
// looks real (ADR-39): the incident is stamped as Jira creates it, recorded at
// once, and adopted by its stamp when the answer was lost.

const startedEvents = (world: ReturnType<typeof drillWorld>) =>
  world.incidents.applied.filter((event) => event.change.kind === 'drill_started');

describe('starting a drill that fails half-way (ADR-39)', () => {
  it('stamps the incident with its drill as Jira creates it', async () => {
    const world = drillWorld();
    await world.service.start(startInput, CALLER);
    expect(world.creator.created[0]?.properties).toEqual([
      { key: 'clockwork.drill', value: { drillId: 'drill-1' } },
    ]);
  });

  it('finishes on retry with the incident it already created, when reading it failed', async () => {
    const world = drillWorld();
    world.jiraGetIssue.mockRejectedValueOnce(new UpstreamUnavailable());
    await expect(world.service.start(startInput, CALLER)).rejects.toBeInstanceOf(
      UpstreamUnavailable,
    );
    expect(await world.drills.get('drill-1')).toMatchObject({
      status: 'starting',
      issue: { key: 'INC-900' },
    });
    const drill = await world.service.start(startInput, CALLER);
    expect(drill).toMatchObject({ issueKey: 'INC-900', status: 'running' });
    expect(world.creator.created).toHaveLength(1);
    expect(startedEvents(world)).toHaveLength(1);
  });

  it('adopts the incident Jira created when its answer was lost', async () => {
    const world = drillWorld();
    const create = world.creator.create.bind(world.creator);
    world.creator.create = async (input) => {
      await create(input);
      throw new UpstreamUnavailable();
    };
    await expect(world.service.start(startInput, CALLER)).rejects.toBeInstanceOf(
      UpstreamUnavailable,
    );
    expect(await world.drills.get('drill-1')).toMatchObject({ status: 'starting', issue: null });
    const drill = await world.service.start(startInput, CALLER);
    expect(drill).toMatchObject({ issueKey: 'INC-900', status: 'running' });
    expect(world.creator.created).toHaveLength(1);
  });

  it('lets only one of two concurrent starts under one key create the incident', async () => {
    const world = drillWorld();
    const results = await Promise.allSettled([
      world.service.start(startInput, CALLER),
      world.service.start(startInput, CALLER),
    ]);
    expect(world.creator.created).toHaveLength(1);
    expect(results.some((result) => result.status === 'fulfilled')).toBe(true);
    for (const result of results)
      if (result.status === 'rejected') expect(result.reason).toBeInstanceOf(UpstreamUnavailable);
    expect(startedEvents(world)).toHaveLength(1);
  });

  it('refuses to restart a start the watchdog closed', async () => {
    const world = drillWorld(COMPLIANCE);
    const create = world.creator.create.bind(world.creator);
    world.creator.create = () => Promise.reject(new UpstreamUnavailable());
    await expect(world.service.start(startInput, CALLER)).rejects.toBeInstanceOf(
      UpstreamUnavailable,
    );
    await world.drills.abandon('drill-1');
    world.creator.create = create;
    await expect(world.service.start(startInput, CALLER)).rejects.toBeInstanceOf(ValidationError);
    expect(world.creator.created).toHaveLength(0);
  });
});
