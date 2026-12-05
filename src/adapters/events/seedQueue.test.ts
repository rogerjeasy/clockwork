import { describe, expect, it, vi } from 'vitest';
import { createSeedQueue, seedEventSchema } from './seedQueue';

describe('SeedQueue (F12)', () => {
  it('pushes one step of one run, one job at a time per installation', async () => {
    const push = vi.fn(() => Promise.resolve());
    await createSeedQueue({ push }).step('r1', 'live');
    expect(push).toHaveBeenCalledWith({
      body: { runId: 'r1', step: 'live' },
      concurrency: { key: 'seed', limit: 1 },
    });
  });

  it('reads back only events it could have pushed', () => {
    expect(seedEventSchema.safeParse({ runId: 'r1', step: 'issues' }).success).toBe(true);
    expect(seedEventSchema.safeParse({ runId: 'r1', step: 'drop-tables' }).success).toBe(false);
  });
});
