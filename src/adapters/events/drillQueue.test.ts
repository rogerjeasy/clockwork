import { describe, expect, it, vi } from 'vitest';
import { createDrillQueue, drillJobSchema } from './drillQueue';

describe('drill queue', () => {
  it('pushes a beat with its delay, kept within Forge’s 15 minutes', async () => {
    const push = vi.fn(() => Promise.resolve());
    const queue = createDrillQueue({ push });
    await queue.beat('drill-1', 2, 15);
    await queue.beat('drill-1', 3, 5000);
    await queue.beat('drill-1', 4, -1);
    expect(push.mock.calls.map((call) => call)).toEqual([
      [{ body: { drillId: 'drill-1', beat: 2 }, delayInSeconds: 15 }],
      [{ body: { drillId: 'drill-1', beat: 3 }, delayInSeconds: 900 }],
      [{ body: { drillId: 'drill-1', beat: 4 }, delayInSeconds: 0 }],
    ]);
  });

  it('reads back only well-formed jobs', () => {
    expect(drillJobSchema.safeParse({ drillId: 'd', beat: 1 }).success).toBe(true);
    expect(drillJobSchema.safeParse({ drillId: 'd', beat: 0 }).success).toBe(false);
  });
});
