import { describe, expect, it, vi } from 'vitest';
import { createMemoryIncidentStore } from '../../testing/fakes';
import { withRecordSync } from './recordTrigger';

const request = (key: string, seq: number | null) => ({
  issueId: '10412',
  issueKey: 'INC-412',
  expectedHead: seq === null ? null : { seq, hash: 'h' },
  idempotencyKey: key,
  requestHash: 'r',
  change: { kind: 'resume' as const, pauseId: 'p', obligationKey: 'k', resumedAt: 'now' },
  actor: 'acc-tomasz',
  at: '2026-11-14T06:00:00.000Z',
});

describe('withRecordSync (F7 C4)', () => {
  it('schedules the incident’s record once a change lands, and only then', async () => {
    const queue = {
      incidentChanged: vi.fn(() => Promise.resolve()),
      incidentNow: vi.fn(),
      readersChanged: vi.fn(),
    };
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const store = withRecordSync(createMemoryIncidentStore(), queue, logger);
    await expect(store.append(request('k1', null))).resolves.toBe('appended');
    await expect(store.append(request('k1', null))).resolves.toBe('duplicate');
    await expect(store.append(request('k2', 5))).resolves.toBe('conflict');
    expect(queue.incidentChanged).toHaveBeenCalledTimes(1);
    expect(queue.incidentChanged).toHaveBeenCalledWith('10412');
  });

  it('never fails the action when the queue refuses: the next change catches the record up', async () => {
    const queue = {
      incidentChanged: vi.fn(() => Promise.reject(new Error('queue full'))),
      incidentNow: vi.fn(),
      readersChanged: vi.fn(),
    };
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const store = withRecordSync(createMemoryIncidentStore(), queue, logger);
    await expect(store.append(request('k1', null))).resolves.toBe('appended');
    expect(logger.warn).toHaveBeenCalledWith('record.schedule_failed', {
      component: 'record',
      issueKey: 'INC-412',
      outcome: 'unscheduled',
      errorCode: 'INTERNAL',
      errorName: 'Error',
    });
  });

  it('reads through to the store it wraps', async () => {
    const inner = createMemoryIncidentStore();
    const queue = {
      incidentChanged: vi.fn(() => Promise.resolve()),
      incidentNow: vi.fn(),
      readersChanged: vi.fn(),
    };
    const store = withRecordSync(inner, queue, { info: vi.fn(), warn: vi.fn(), error: vi.fn() });
    await store.append(request('k1', null));
    await expect(store.load('10412')).resolves.toMatchObject({ head: { seq: 1 } });
    await expect(store.chain('10412')).resolves.toHaveLength(1);
    await expect(store.loadMany(['10412'])).resolves.toHaveLength(1);
    await expect(store.loadReports(['10412'])).resolves.toHaveLength(1);
    await expect(store.findApplied('k1')).resolves.toMatchObject({ issueId: '10412' });
    await expect(store.activeSince('2026-01-01T00:00:00.000Z', 5)).resolves.toEqual(['10412']);
  });
});
