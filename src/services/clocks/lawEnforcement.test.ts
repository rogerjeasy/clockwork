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

// A law-enforcement delay of HIPAA notices (45 CFR 164.412, ADR-41): an oral
// statement for at most 30 days, a written one for its stated period, and
// every notice of the breach paused together.

const ISSUE = {
  id: '10042',
  key: 'INC-412',
  projectKey: 'INC',
  createdAt: '2026-06-10T14:00:00.000Z',
};
const H = 'northwind-holdings:us-hipaa';
const INDIVIDUALS = `${H}:individuals`;
const HHS = `${H}:hhs`;

let keys = 0;
const key = () => `00000000-0000-4000-8000-${String((keys += 1)).padStart(12, '0')}`;

async function decided() {
  let now = '2026-06-12T14:00:00.000Z';
  const incidents = createMemoryIncidentStore();
  const clocks = createClockService({
    jira: fakeJira(ISSUE),
    incidents,
    profiles: createMemoryProfileStore(US_PROFILE),
    access: fixedAccess({
      roles: ['compliance', 'dpo'],
      source: 'mapped',
      jiraAdmin: false,
      canEditIssues: false,
    }),
    regimes: BUILTIN_REGIMES,
    catalogue: createMemoryCatalogueStore(DEMO_CATALOGUE),
    grounds: () => Promise.resolve({ factsHash: 'a'.repeat(64), record: null }),
    now: () => now,
    newId: () => key(),
    sha256: (input: string) => createHash('sha256').update(input).digest('hex'),
    events: createRecordingEvents(),
  });
  const board = await clocks.recordDecision('INC-412', 'acc-daniel', {
    regimeId: 'us-hipaa',
    outcome: 'breach_500',
    entityIds: ['northwind-holdings'],
    rationale: 'PHI of 812 people exposed',
    idempotencyKey: key(),
  });
  now = '2026-07-01T14:00:00.000Z';
  const dueOf = (k: string) => board.obligations.find((o) => o.key === k)?.dueAt ?? '';
  const pause = (k: string, extra: Record<string, unknown> = {}) =>
    clocks.pause('INC-412', 'acc-daniel', {
      obligationKey: k,
      expectedDueAt: dueOf(k),
      reason: 'FBI field office request',
      idempotencyKey: key(),
      ...extra,
    });
  return {
    clocks,
    incidents,
    pause,
    setNow: (at: string) => {
      now = at;
    },
  };
}

const find = (board: { obligations: readonly { key: string }[] }, k: string) =>
  board.obligations.find((o) => o.key === k) as
    { state: string; dueAt: string | null; adjustments: { activePause: unknown } } | undefined;

describe('a law-enforcement delay (45 CFR 164.412)', () => {
  it('ends an oral statement’s pause by itself after 30 days, and says when', async () => {
    const { pause, clocks, setNow } = await decided();
    const paused = await pause(INDIVIDUALS, { statement: 'oral' });
    expect(find(paused, INDIVIDUALS)?.adjustments.activePause).toMatchObject({
      statement: 'oral',
      endsAt: '2026-07-31T14:00:00.000Z',
    });
    setNow('2026-08-01T14:00:00.000Z');
    const later = await clocks.getBoard('INC-412', 'acc-daniel');
    expect(find(later, INDIVIDUALS)).toMatchObject({
      state: 'running',
      dueAt: '2026-09-08T14:00:00.000Z',
    });
  });

  it('lets a written statement replace an oral one, and needs the period it states', async () => {
    const { pause, setNow } = await decided();
    await pause(INDIVIDUALS, { statement: 'oral' });
    setNow('2026-07-21T14:00:00.000Z');
    await expect(pause(INDIVIDUALS, { statement: 'written' })).rejects.toBeInstanceOf(
      ValidationError,
    );
    const board = await pause(INDIVIDUALS, {
      statement: 'written',
      until: '2026-09-14T14:00:00.000Z',
    });
    expect(find(board, INDIVIDUALS)?.adjustments.activePause).toMatchObject({
      statement: 'written',
      endsAt: '2026-09-14T14:00:00.000Z',
    });
    await expect(pause(INDIVIDUALS, { statement: 'oral' })).rejects.toBeInstanceOf(ValidationError);
  });

  it('refuses a written period that has already ended, and a period without a written statement', async () => {
    const { pause } = await decided();
    await expect(
      pause(INDIVIDUALS, { statement: 'written', until: '2026-06-30T14:00:00.000Z' }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      pause(INDIVIDUALS, { statement: 'oral', until: '2026-08-30T14:00:00.000Z' }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('pauses and resumes every running notice of the breach together, in one record each', async () => {
    const { pause, clocks, incidents } = await decided();
    const board = await pause(INDIVIDUALS, { statement: 'oral', together: true });
    expect(find(board, INDIVIDUALS)?.state).toBe('paused');
    expect(find(board, HHS)?.state).toBe('paused');
    const change = incidents.applied.at(-1)?.change;
    expect(change?.kind === 'pause' && change.also?.map((p) => p.obligationKey)).toEqual([HHS]);
    const resumed = await clocks.resume('INC-412', 'acc-daniel', {
      obligationKey: INDIVIDUALS,
      together: true,
      idempotencyKey: key(),
    });
    expect(find(resumed, HHS)?.state).not.toBe('paused');
    expect(find(resumed, INDIVIDUALS)?.state).not.toBe('paused');
  });

  it('still pauses one notice alone', async () => {
    const { pause } = await decided();
    const board = await pause(INDIVIDUALS);
    expect(find(board, INDIVIDUALS)?.state).toBe('paused');
    expect(find(board, HHS)?.state).not.toBe('paused');
  });

  it('refuses a second pause over one in effect', async () => {
    const { pause } = await decided();
    await pause(INDIVIDUALS, { statement: 'written', until: '2026-09-14T14:00:00.000Z' });
    await expect(pause(INDIVIDUALS)).rejects.toBeInstanceOf(ValidationError);
  });
});
