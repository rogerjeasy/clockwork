import { describe, expect, it } from 'vitest';
import { createMemoryDrillStore, createRecordingDrillQueue } from '../../testing/drillFakes';
import { CALLER, drillWorld, startInput } from '../../testing/drillWorld';
import { segmentText } from '../../testing/comments';
import { createDrillWatchdog } from './drillWatchdog';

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

describe('drill watchdog', () => {
  it('restarts only running drills whose last beat is stale', async () => {
    const drills = createMemoryDrillStore();
    const queue = createRecordingDrillQueue();
    const base = {
      scenario: 'sec-materiality',
      projectKey: 'INC',
      entityId: null,
      compression: 60,
      startedBy: 'acc-maya',
      requestHash: 'h',
    };
    for (const [id, createdAt] of [
      ['stale', '2026-11-14T01:00:00.000Z'],
      ['fresh', '2026-11-14T01:09:00.000Z'],
    ] as const) {
      await drills.reserve({ ...base, id, createdAt, idempotencyKey: id });
      await drills.attachIssue(
        id,
        { id, key: 'INC-1', summary: 's' },
        { startedAt: createdAt, stopsBy: createdAt },
      );
    }
    await drills.claimBeat('stale', 1, '2026-11-14T01:05:00.000Z');
    const watchdog = createDrillWatchdog({ drills, queue, now: () => '2026-11-14T01:10:00.000Z' });
    await expect(watchdog.restartStale()).resolves.toBe(1);
    expect(queue.pushed).toEqual([{ drillId: 'stale', beat: 2, delaySeconds: 0 }]);
  });
});
