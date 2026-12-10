import { describe, expect, it } from 'vitest';
import { CALLER, drillWorld, startInput } from '../../testing/drillWorld';
import { segmentText } from '../../testing/comments';

async function running() {
  const world = drillWorld();
  await world.service.start({ ...startInput, entityId: 'northwind-payments' }, CALLER);
  return world;
}

describe('drill beat (F10, ADR-39)', () => {
  it('escalates the drill at its virtual time, marked DRILL, and schedules the next beat', async () => {
    const world = await running();
    // 13 real minutes at 60× is 13 virtual hours: past half of DORA's 24 h backstop.
    world.clock.set('2026-11-14T01:13:00.000Z');
    await expect(world.beat.beat({ drillId: 'drill-1', beat: 1 })).resolves.toBe('ran');
    expect(world.incidents.applied.at(-1)).toMatchObject({
      change: { kind: 'escalation', threshold: 0.5 },
      at: '2026-11-14T14:00:00.000Z',
    });
    expect(world.posted[0]?.[0]?.map(segmentText).join('')).toContain('DRILL');
    expect(world.queue.pushed.at(-1)).toEqual({ drillId: 'drill-1', beat: 2, delaySeconds: 15 });
  });

  it('wakes when the next threshold is crossed, sooner than its slowest beat', async () => {
    const world = await running();
    // 17 min 55 s at 60×: DORA's backstop reaches 75% five drill minutes later, five real seconds.
    world.clock.set('2026-11-14T01:17:55.000Z');
    await world.beat.beat({ drillId: 'drill-1', beat: 1 });
    expect(world.queue.pushed.at(-1)).toEqual({ drillId: 'drill-1', beat: 2, delaySeconds: 5 });
  });

  it('tries once more when scheduling the next beat fails', async () => {
    const world = await running();
    const push = world.queue.beat.bind(world.queue);
    let failures = 1;
    world.queue.beat = (...args) =>
      failures-- > 0 ? Promise.reject(new Error('queue down')) : push(...args);
    world.clock.set('2026-11-14T01:01:00.000Z');
    await world.beat.beat({ drillId: 'drill-1', beat: 1 });
    expect(world.queue.pushed.at(-1)).toMatchObject({ drillId: 'drill-1', beat: 2 });
  });

  it('keeps retrying a drill that fails to conclude only for a while past its time limit', async () => {
    const world = await running();
    world.drills.finish = () => Promise.reject(new Error('sql down'));
    world.clock.set('2026-11-14T02:31:00.000Z');
    await expect(world.beat.beat({ drillId: 'drill-1', beat: 1 })).rejects.toThrow('sql down');
    expect(world.queue.pushed.at(-1)).toEqual({ drillId: 'drill-1', beat: 2, delaySeconds: 15 });
    world.clock.set('2026-11-14T02:36:00.000Z');
    await expect(world.beat.beat({ drillId: 'drill-1', beat: 2 })).rejects.toThrow('sql down');
    expect(world.queue.pushed.map((pushed) => pushed.beat)).toEqual([1, 2]);
  });

  it('drops a repeated delivery, and a beat of a drill that is gone', async () => {
    const world = await running();
    await world.beat.beat({ drillId: 'drill-1', beat: 1 });
    const pushed = world.queue.pushed.length;
    await expect(world.beat.beat({ drillId: 'drill-1', beat: 1 })).resolves.toBe('duplicate');
    await expect(world.beat.beat({ drillId: 'nope', beat: 1 })).resolves.toBe('gone');
    expect(world.queue.pushed).toHaveLength(pushed);
  });

  it('ends the drill when its time limit passes, and stops beating', async () => {
    const world = await running();
    world.clock.set('2026-11-14T02:31:00.000Z');
    await expect(world.beat.beat({ drillId: 'drill-1', beat: 1 })).resolves.toBe('ended');
    const drill = await world.drills.get('drill-1');
    expect(drill).toMatchObject({
      status: 'ended',
      end: { reason: 'time_limit', endedAt: '2026-11-14T02:30:00.000Z' },
    });
    // Escalations fired on the way are in the report; nothing more is scheduled.
    expect(drill?.report?.escalations.length).toBeGreaterThan(0);
    expect(world.queue.pushed.map((p) => p.beat)).toEqual([1]);
    await expect(world.beat.beat({ drillId: 'drill-1', beat: 2 })).resolves.toBe('gone');
  });

  it('completes the drill once every obligation is closed', async () => {
    const world = await running();
    const { id } = world.creator.issue('INC-900');
    // The team decides DORA is not major and the breach unlikely to be a risk: nothing is owed.
    const loaded = await world.incidents.load(id);
    let head = loaded.head;
    for (const [regimeId, outcome, kind] of [
      ['eu-dora', 'not_major', 'classification'],
      ['eu-gdpr', 'unlikely_risk', 'data_risk'],
      ['uk-gdpr', 'unlikely_risk', 'data_risk'],
    ] as const) {
      await world.incidents.append({
        issueId: id,
        issueKey: 'INC-900',
        expectedHead: head,
        idempotencyKey: regimeId,
        requestHash: 'r',
        change: {
          kind: 'decision',
          decision: {
            id: regimeId,
            regimeId,
            entityIds: ['northwind-payments'],
            kind,
            outcome,
            decidedAt: '2026-11-14T02:00:00.000Z',
            decidedBy: 'acc-maya',
          },
          rationale: 'Drill',
        },
        actor: 'acc-maya',
        at: '2026-11-14T02:00:00.000Z',
      });
      head = (await world.incidents.load(id)).head;
    }
    world.clock.set('2026-11-14T01:02:00.000Z');
    await expect(world.beat.beat({ drillId: 'drill-1', beat: 1 })).resolves.toBe('ended');
    const drill = await world.drills.get('drill-1');
    expect(drill?.end?.reason).toBe('completed');
    expect(drill?.report?.obligations.every((o) => o.result === 'not_required')).toBe(true);
  });

  it('finishes a drill a person ended whose report was not yet written', async () => {
    const world = await running();
    const { id } = world.creator.issue('INC-900');
    await world.incidents.append({
      issueId: id,
      issueKey: 'INC-900',
      expectedHead: (await world.incidents.load(id)).head,
      idempotencyKey: 'end',
      requestHash: 'r',
      change: {
        kind: 'drill_ended',
        end: {
          drillId: 'drill-1',
          reason: 'ended',
          endedAt: '2026-11-14T01:10:00.000Z',
          by: 'acc-maya',
        },
      },
      actor: 'acc-maya',
      at: '2026-11-14T11:00:00.000Z',
    });
    world.clock.set('2026-11-14T01:11:00.000Z');
    await expect(world.beat.beat({ drillId: 'drill-1', beat: 1 })).resolves.toBe('ended');
    expect(await world.drills.get('drill-1')).toMatchObject({
      end: { reason: 'ended', endedAt: '2026-11-14T01:10:00.000Z' },
    });
  });
});
