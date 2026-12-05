import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { BUILTIN_REGIMES, DEMO_CATALOGUE } from '../../domain/rules/builtin';
import { ValidationError } from '../../platform/errors';
import { createMemoryCatalogueStore } from '../../testing/impactFakes';
import {
  createMemoryIncidentStore,
  createMemoryProfileStore,
  createRecordingEvents,
  fakeJira,
  fixedAccess,
} from '../../testing/fakes';
import { US_PROFILE } from '../../testing/usProfile';
import { createClockService } from './clockService';

// A decision that records a dated event, such as an extortion payment under
// 23 NYCRR 500.17(c) (ADR-41): the time is the person's, within bounds.

const ISSUE = {
  id: '10042',
  key: 'INC-412',
  projectKey: 'INC',
  createdAt: '2026-11-25T14:00:00.000Z',
};
const HOLDINGS = 'northwind-holdings';
const NOTICE = `${HOLDINGS}:us-nydfs-500-17c:payment_notice`;

let keys = 0;
const key = () => `00000000-0000-4000-8000-${String((keys += 1)).padStart(12, '0')}`;

function service() {
  const incidents = createMemoryIncidentStore();
  const clocks = createClockService({
    jira: fakeJira(ISSUE),
    incidents,
    profiles: createMemoryProfileStore(US_PROFILE),
    access: fixedAccess({
      roles: ['compliance'],
      source: 'mapped',
      jiraAdmin: false,
      canEditIssues: false,
    }),
    regimes: BUILTIN_REGIMES,
    catalogue: createMemoryCatalogueStore(DEMO_CATALOGUE),
    grounds: () => Promise.resolve({ factsHash: 'a'.repeat(64), record: null }),
    now: () => '2026-11-25T18:00:00.000Z',
    newId: () => key(),
    sha256: (input: string) => createHash('sha256').update(input).digest('hex'),
    events: createRecordingEvents(),
  });
  return { clocks, incidents };
}

const payment = (overrides: Record<string, unknown> = {}) => ({
  regimeId: 'us-nydfs-500-17c',
  outcome: 'payment_made',
  entityIds: [HOLDINGS],
  rationale: 'Board approved the payment',
  idempotencyKey: key(),
  ...overrides,
});

describe('recording a dated event (ADR-41)', () => {
  it('offers the event before anything is owed, asking when it happened', async () => {
    const board = await service().clocks.getBoard('INC-412', 'acc-tomasz');
    expect(board.obligations.some((o) => o.regime.id === 'us-nydfs-500-17c')).toBe(false);
    expect(board.decisionsNeeded.some((t) => t.regimeId === 'us-nydfs-500-17c')).toBe(false);
    expect(board.decidable.find((t) => t.regimeId === 'us-nydfs-500-17c')).toMatchObject({
      entityIds: [HOLDINGS],
      event: { label: 'When was the payment made?' },
    });
  });

  it('counts from the time stated and keeps both times in the record', async () => {
    const { clocks, incidents } = service();
    const board = await clocks.recordDecision(
      'INC-412',
      'acc-tomasz',
      payment({ occurredAt: '2026-11-25T16:30:00.000Z' }),
    );
    const notice = board.obligations.find((o) => o.key === NOTICE);
    expect(notice?.dueAt).toBe('2026-11-26T16:30:00.000Z');
    expect(notice?.decision).toMatchObject({
      decidedAt: '2026-11-25T18:00:00.000Z',
      occurredAt: '2026-11-25T16:30:00.000Z',
    });
    expect(incidents.applied.at(-1)?.change).toMatchObject({
      decision: { occurredAt: '2026-11-25T16:30:00.000Z', decidedAt: '2026-11-25T18:00:00.000Z' },
    });
  });

  it('takes the time of recording when none is stated', async () => {
    const board = await service().clocks.recordDecision('INC-412', 'acc-tomasz', payment());
    expect(board.obligations.find((o) => o.key === NOTICE)?.dueAt).toBe('2026-11-26T18:00:00.000Z');
  });

  it('records a time a little ahead of the server clock as the server’s time (device skew)', async () => {
    const board = await service().clocks.recordDecision(
      'INC-412',
      'acc-tomasz',
      payment({ occurredAt: '2026-11-25T18:01:00.000Z' }),
    );
    expect(board.obligations.find((o) => o.key === NOTICE)?.decision?.occurredAt).toBe(
      '2026-11-25T18:00:00.000Z',
    );
  });

  it('refuses a time in the future', async () => {
    await expect(
      service().clocks.recordDecision(
        'INC-412',
        'acc-tomasz',
        payment({ occurredAt: '2026-11-25T19:00:00.000Z' }),
      ),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('refuses a time before awareness', async () => {
    await expect(
      service().clocks.recordDecision(
        'INC-412',
        'acc-tomasz',
        payment({ occurredAt: '2026-11-25T13:00:00.000Z' }),
      ),
    ).rejects.toThrow('before awareness');
  });

  it('refuses a stated time for a regime whose decision is not an event', async () => {
    await expect(
      service().clocks.recordDecision('INC-412', 'acc-tomasz', {
        ...payment({ occurredAt: '2026-11-25T16:30:00.000Z' }),
        regimeId: 'us-sec-8k',
        outcome: 'material',
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('stores no time with an outcome that owes nothing', async () => {
    const { clocks, incidents } = service();
    await clocks.recordDecision(
      'INC-412',
      'acc-tomasz',
      payment({ outcome: 'recorded_in_error', occurredAt: '2026-11-25T16:30:00.000Z' }),
    );
    const change = incidents.applied.at(-1)?.change;
    expect(change?.kind === 'decision' && change.decision.occurredAt).toBe(undefined);
  });
});
