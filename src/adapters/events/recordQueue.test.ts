import { describe, expect, it, vi } from 'vitest';
import { createRecordQueue, recordJobSchema, RECORD_DELAY_SECONDS } from './recordQueue';

describe('RecordQueue (F7 C4)', () => {
  it('syncs an incident’s record after a short delay, one record job at a time', async () => {
    const push = vi.fn(() => Promise.resolve({ jobId: 'j' }));
    await createRecordQueue({ push }).incidentChanged('10412');
    expect(push).toHaveBeenCalledWith({
      body: { kind: 'incident', issueId: '10412' },
      delayInSeconds: RECORD_DELAY_SECONDS,
      concurrency: { key: 'regulatory-record', limit: 1 },
    });
    expect(RECORD_DELAY_SECONDS).toBe(30);
  });

  it('syncs an incident’s record at once when someone asks', async () => {
    const push = vi.fn(() => Promise.resolve({ jobId: 'j' }));
    await createRecordQueue({ push }).incidentNow('10412');
    expect(push).toHaveBeenCalledWith({
      body: { kind: 'incident', issueId: '10412', force: true },
      concurrency: { key: 'regulatory-record', limit: 1 },
    });
  });

  it('updates the space’s readers at once', async () => {
    const push = vi.fn(() => Promise.resolve({ jobId: 'j' }));
    await createRecordQueue({ push }).readersChanged();
    expect(push).toHaveBeenCalledWith({
      body: { kind: 'readers' },
      concurrency: { key: 'regulatory-record', limit: 1 },
    });
  });

  it('reads back only the jobs it writes', () => {
    expect(recordJobSchema.parse({ kind: 'incident', issueId: '10412' })).toEqual({
      kind: 'incident',
      issueId: '10412',
    });
    expect(recordJobSchema.safeParse({ kind: 'incident' }).success).toBe(false);
    expect(recordJobSchema.safeParse({ kind: 'other' }).success).toBe(false);
  });
});
