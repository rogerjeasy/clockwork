import { describe, expect, it, vi } from 'vitest';
import { createMemoryIncidentStore } from '../../testing/fakes';
import type { JqlSync } from './jqlSync';
import { withJqlSync } from './jqlTrigger';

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

describe('withJqlSync (ADR-48)', () => {
  it('brings the incident’s JQL state up to date once a change lands, and only then', async () => {
    const jql = {
      incidentChanged: vi.fn<JqlSync['incidentChanged']>(() => Promise.resolve('written')),
    };
    const inner = createMemoryIncidentStore();
    const store = withJqlSync(inner, jql);
    await expect(store.append(request('k1', null))).resolves.toBe('appended');
    await expect(store.append(request('k1', null))).resolves.toBe('duplicate');
    await expect(store.append(request('k2', 5))).resolves.toBe('conflict');
    expect(jql.incidentChanged).toHaveBeenCalledTimes(1);
    expect(jql.incidentChanged).toHaveBeenCalledWith('10412', 'INC-412');
    await expect(store.load('10412')).resolves.toEqual(await inner.load('10412'));
  });
});
