import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import international from '../../../rules/golden/international.profile.json';
import { BUILTIN_REGIMES, DEMO_CATALOGUE, loadProfile } from '../../domain/rules/builtin';
import { ValidationError } from '../../platform/errors';
import type { ProjectAccess } from '../../ports/access';
import {
  createMemoryIncidentStore,
  createMemoryProfileStore,
  createRecordingEvents,
  fakeJira,
  fixedAccess,
} from '../../testing/fakes';
import { createMemoryCatalogueStore } from '../../testing/impactFakes';
import type { DecisionGrounds } from '../classify/classifyService';
import { createClockService } from './clockService';

// A decision that records an event the law counts from (ADR-42): the
// Australian ransomware payment report runs 72 hours from the payment, which
// people record in Clockwork after it was made.

const ISSUE = {
  id: '20001',
  key: 'INC-77',
  projectKey: 'INC',
  createdAt: '2026-11-17T01:00:00.000Z',
};
const COMPLIANCE: ProjectAccess = {
  roles: ['compliance'],
  source: 'mapped',
  jiraAdmin: false,
  canEditIssues: false,
};
const GROUNDS: DecisionGrounds = { factsHash: 'a'.repeat(64), record: null };
const REPORT = 'harbour-retail:au-ransomware:payment_report';
let keys = 0;
const key = () => `00000000-0000-4000-8000-${String((keys += 1)).padStart(12, '0')}`;

function service() {
  const incidents = createMemoryIncidentStore();
  const clocks = createClockService({
    jira: fakeJira(ISSUE),
    incidents,
    profiles: createMemoryProfileStore(loadProfile(international)),
    access: fixedAccess(COMPLIANCE),
    regimes: BUILTIN_REGIMES,
    catalogue: createMemoryCatalogueStore(DEMO_CATALOGUE),
    grounds: () => Promise.resolve(GROUNDS),
    now: () => '2026-11-20T03:00:00.000Z',
    newId: () => key(),
    sha256: (input: string) => createHash('sha256').update(input).digest('hex'),
    events: createRecordingEvents(),
  });
  return { clocks, incidents };
}

const decide = (regimeId: string, outcome: string, entityIds: string[], occurredAt?: string) => ({
  regimeId,
  outcome,
  entityIds,
  rationale: 'Payment authorised by the board',
  ...(occurredAt !== undefined && { occurredAt }),
  idempotencyKey: key(),
});

describe('recordDecision with a stated event time (ADR-42)', () => {
  it('runs the clock from the stated time and keeps its own time of recording', async () => {
    const { clocks, incidents } = service();
    const board = await clocks.recordDecision(
      'INC-77',
      'acc-tomasz',
      decide('au-ransomware', 'payment_made', ['harbour-retail'], '2026-11-18T23:00:00.000Z'),
    );
    expect(board.obligations.find((o) => o.key === REPORT)).toMatchObject({
      state: 'running',
      dueAt: '2026-11-21T23:00:00.000Z',
      decision: {
        decidedAt: '2026-11-20T03:00:00.000Z',
        occurredAt: '2026-11-18T23:00:00.000Z',
      },
    });
    expect(incidents.applied[0]?.change).toMatchObject({
      decision: { decidedAt: '2026-11-20T03:00:00.000Z', occurredAt: '2026-11-18T23:00:00.000Z' },
    });
  });

  it('keeps the earliest stated time, and says a later statement did not move the clock', async () => {
    const { clocks } = service();
    const paid = (at: string) =>
      clocks.recordDecision(
        'INC-77',
        'acc-tomasz',
        decide('au-ransomware', 'payment_made', ['harbour-retail'], at),
      );
    await paid('2026-11-18T23:00:00.000Z');
    const board = await paid('2026-11-19T10:00:00.000Z');
    expect(board.obligations.find((o) => o.key === REPORT)).toMatchObject({
      dueAt: '2026-11-21T23:00:00.000Z',
      decision: { occurredAt: '2026-11-18T23:00:00.000Z', restatedAt: '2026-11-19T10:00:00.000Z' },
    });
  });

  it('moves the clock to a corrected, earlier time', async () => {
    const { clocks } = service();
    const paid = (at: string) =>
      clocks.recordDecision(
        'INC-77',
        'acc-tomasz',
        decide('au-ransomware', 'payment_made', ['harbour-retail'], at),
      );
    await paid('2026-11-18T23:00:00.000Z');
    const board = await paid('2026-11-18T10:00:00.000Z');
    const report = board.obligations.find((o) => o.key === REPORT);
    expect(report).toMatchObject({
      dueAt: '2026-11-21T10:00:00.000Z',
      decision: { occurredAt: '2026-11-18T10:00:00.000Z' },
    });
    expect(report?.decision).not.toHaveProperty('restatedAt');
  });

  it('offers the question with the decision, so the dialog can ask it', async () => {
    const board = await service().clocks.getBoard('INC-77', 'acc-tomasz');
    expect(board.decidable.find((t) => t.regimeId === 'au-ransomware')?.eventTime).toEqual({
      label: 'When the payment was made, or when you became aware it was made on your behalf',
      help: 'The 72 hours run from this moment, not from when you record it here.',
    });
    expect(board.decidable.find((t) => t.regimeId === 'au-soci')?.eventTime).toBeUndefined();
  });

  it('records a time a little ahead of the server as the server time (device skew)', async () => {
    const { clocks, incidents } = service();
    await clocks.recordDecision(
      'INC-77',
      'acc-tomasz',
      decide('au-ransomware', 'payment_made', ['harbour-retail'], '2026-11-20T03:01:00.000Z'),
    );
    expect(incidents.applied[0]?.change).toMatchObject({
      decision: { occurredAt: '2026-11-20T03:00:00.000Z' },
    });
  });

  it.each([
    ['a payment without its time', decide('au-ransomware', 'payment_made', ['harbour-retail'])],
    [
      'a time in the future',
      decide('au-ransomware', 'payment_made', ['harbour-retail'], '2026-11-20T03:05:00.000Z'),
    ],
    [
      'a time with an outcome that starts no clock',
      decide('au-ransomware', 'no_payment', ['harbour-retail'], '2026-11-18T23:00:00.000Z'),
    ],
    [
      'a time for a regime that counts from no stated event',
      decide('au-soci', 'critical', ['harbour-grid'], '2026-11-18T23:00:00.000Z'),
    ],
  ])('refuses %s', async (_label, input) => {
    await expect(
      service().clocks.recordDecision('INC-77', 'acc-tomasz', input),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('accepts a time before the incident was logged in Jira: it only makes the deadline earlier', async () => {
    const board = await service().clocks.recordDecision(
      'INC-77',
      'acc-tomasz',
      decide('au-ransomware', 'payment_made', ['harbour-retail'], '2026-11-16T20:00:00.000Z'),
    );
    expect(board.obligations.find((o) => o.key === REPORT)).toMatchObject({
      state: 'overdue',
      dueAt: '2026-11-19T20:00:00.000Z',
    });
  });

  it('records "no payment" without a time', async () => {
    const board = await service().clocks.recordDecision(
      'INC-77',
      'acc-tomasz',
      decide('au-ransomware', 'no_payment', ['harbour-retail']),
    );
    expect(board.obligations.find((o) => o.key === REPORT)?.state).toBe('not_required');
  });
});
