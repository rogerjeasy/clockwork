import { describe, expect, it } from 'vitest';
import { NotFoundError, PermissionError, UpstreamUnavailable } from '../../platform/errors';
import { CALLER, COMPLIANCE, drillWorld, startInput } from '../../testing/drillWorld';

const end = { drillId: 'drill-1', idempotencyKey: startInput.idempotencyKey };

/** A drill the register holds whose incident never got its `drill.started` event. */
async function unchained(world: ReturnType<typeof drillWorld>) {
  await world.drills.reserve({
    id: 'drill-1',
    scenario: 'sec-materiality',
    projectKey: 'INC',
    entityId: null,
    compression: 60,
    startedBy: 'acc-maya',
    createdAt: '2026-11-14T01:00:00.000Z',
    idempotencyKey: 'k',
    requestHash: 'h',
  });
  await world.creator.create({
    projectKey: 'INC',
    issueTypeId: '1',
    summary: 'DRILL',
    description: '',
    labels: [],
  });
  await world.drills.recordIssue('drill-1', { id: '30000', key: 'INC-900', summary: 'DRILL' });
  await world.drills.attachIssue(
    'drill-1',
    { id: '30000', key: 'INC-900', summary: 'DRILL' },
    { startedAt: '2026-11-14T01:00:00.000Z', stopsBy: '2026-11-14T02:30:00.000Z' },
  );
}

describe('drill start, edge cases', () => {
  it('says so when there is no incident project to create the drill in', async () => {
    const world = drillWorld(COMPLIANCE, { projects: [] });
    await expect(
      world.service.start({ scenario: 'sec-materiality' }, CALLER),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('records no services when the catalogue lacks them, or the scenario names none', async () => {
    const world = drillWorld(COMPLIANCE, { catalogue: false });
    await world.service.start(startInput, CALLER);
    const ransomware = drillWorld();
    await ransomware.service.start({ ...startInput, scenario: 'ransomware-hospital' }, CALLER);
    for (const { incidents } of [world, ransomware])
      expect(incidents.applied.some((r) => r.change.kind === 'impact_services')).toBe(false);
  });

  it('does not start a second beat when a repeated start finds the drill running or ended', async () => {
    const world = drillWorld();
    await world.service.start(startInput, CALLER);
    await world.beat.beat({ drillId: 'drill-1', beat: 1 });
    await world.service.start(startInput, CALLER);
    await world.service.end(end, CALLER);
    await expect(world.service.start(startInput, CALLER)).resolves.toMatchObject({
      status: 'ended',
    });
    expect(world.queue.pushed.map((p) => p.beat)).toEqual([1, 2]);
  });

  it('writes through a concurrent change, and gives up after three', async () => {
    const world = drillWorld();
    world.incidents.conflictNext(2);
    await world.service.start(startInput, CALLER);
    expect(world.incidents.applied[0]?.change.kind).toBe('drill_started');
    const busy = drillWorld();
    busy.incidents.conflictNext(3);
    await expect(busy.service.start(startInput, CALLER)).rejects.toBeInstanceOf(
      UpstreamUnavailable,
    );
  });
});

describe('drill end and report, edge cases', () => {
  it('lets only someone who may run drills end one', async () => {
    const world = drillWorld();
    await world.service.start(startInput, CALLER);
    world.setAccess({ ...COMPLIANCE, roles: ['legal'] });
    await expect(world.service.end(end, CALLER)).rejects.toBeInstanceOf(PermissionError);
  });

  it('writes the PDF without names or a profile when they cannot be read', async () => {
    const world = drillWorld(COMPLIANCE, { names: false });
    await world.service.start(startInput, CALLER);
    await world.service.end(end, CALLER);
    await world.service.exportReport({ drillId: 'drill-1', format: 'pdf' }, CALLER);
    expect(world.renderer.reportPdf).toHaveBeenCalledWith(
      expect.objectContaining({
        meta: expect.arrayContaining([['Started by', 'acc-maya']]) as unknown,
      }),
    );
  });

  it('ends a drill whose start never reached its incident, from the register', async () => {
    const world = drillWorld(COMPLIANCE, { profile: null });
    await unchained(world);
    world.clock.set('2026-11-14T02:31:00.000Z');
    await expect(world.beat.beat({ drillId: 'drill-1', beat: 1 })).resolves.toBe('ended');
    expect(await world.drills.get('drill-1')).toMatchObject({
      end: { reason: 'time_limit', endedAt: '2026-11-14T02:30:00.000Z' },
      report: { obligations: [] },
    });
    expect(world.incidents.applied).toHaveLength(0);
  });

  it('lists running drills newest first', async () => {
    const world = drillWorld();
    await world.service.start(startInput, CALLER);
    world.clock.set('2026-11-14T01:01:00.000Z');
    await world.service.start(
      { ...startInput, idempotencyKey: '7a0e3a8e-2f6b-4f61-9d1e-333333333333' },
      CALLER,
    );
    const view = await world.service.view(CALLER);
    expect(view.drills.map((drill) => drill.id)).toEqual(['drill-2', 'drill-1']);
  });
});
