import { describe, expect, it } from 'vitest';
import { contracts } from './registry';
import { SAMPLE_BOARD } from '../testing/sampleBoard';

const KEY = '5f0c6a8e-3b7d-4c2a-9e1f-2d4b6a8c0e1f';

describe('v1.clocks.getBoard', () => {
  const { input, output } = contracts['v1.clocks.getBoard'];

  it('takes no input; the incident comes from the Forge context', () => {
    expect(input.safeParse({ issueKey: 'INC-1' }).success).toBe(false);
  });

  it('accepts a board and drops fields it does not know, so additions never break readers', () => {
    const parsed = output.parse({ ...SAMPLE_BOARD, futureField: 1 });
    expect(parsed).toEqual(SAMPLE_BOARD);
  });

  it('rejects a state it does not know, which would be a breaking change', () => {
    const [obligation] = SAMPLE_BOARD.obligations;
    if (!obligation) throw new Error('sample has no obligation');
    const broken = { ...SAMPLE_BOARD, obligations: [{ ...obligation, state: 'vanished' }] };
    expect(output.safeParse(broken).success).toBe(false);
  });
});

describe('v1.decisions.record', () => {
  const { input } = contracts['v1.decisions.record'];
  const valid = {
    regimeId: 'eu-dora',
    outcome: 'major',
    entityIds: ['northwind-payments'],
    rationale: 'Critical function affected; 14 EU clients in 5 member states.',
    idempotencyKey: KEY,
  };

  it('accepts a decision for one or more entities', () => {
    expect(input.parse(valid)).toEqual(valid);
  });

  it('never takes the decision time from the client; the server records it', () => {
    expect(input.safeParse({ ...valid, decidedAt: '2026-11-14T01:44:00.000Z' }).success).toBe(
      false,
    );
  });

  it('requires an idempotency key and at least one entity', () => {
    expect(input.safeParse({ ...valid, idempotencyKey: 'x' }).success).toBe(false);
    expect(input.safeParse({ ...valid, entityIds: [] }).success).toBe(false);
  });

  it('caps the rationale', () => {
    expect(input.safeParse({ ...valid, rationale: 'x'.repeat(2001) }).success).toBe(false);
  });
});

describe('clock and obligation mutations', () => {
  it('binds pause and extend to the due time the caller saw, so stale requests are refused', () => {
    const pause = contracts['v1.clocks.pause'].input;
    expect(
      pause.safeParse({ obligationKey: 'a:b:c', reason: 'Law enforcement', idempotencyKey: KEY })
        .success,
    ).toBe(false);
    const extend = contracts['v1.clocks.extend'].input;
    expect(
      extend.parse({
        obligationKey: 'a:b:c',
        expectedDueAt: '2026-12-02T22:30:00.000Z',
        newDueAt: '2027-01-01T22:30:00.000Z',
        grantedBy: 'U.S. Attorney General',
        reason: 'Item 1.05(c) delay',
        idempotencyKey: KEY,
      }).newDueAt,
    ).toBe('2027-01-01T22:30:00.000Z');
  });

  it('adds a manual obligation with a counterpart, a due time and an optional owner', () => {
    const add = contracts['v1.obligations.addManual'].input;
    expect(
      add.safeParse({
        label: 'Notify Acme Ltd under contract C-2041',
        counterpart: 'Acme Ltd',
        dueAt: '2026-11-15T01:12:00.000Z',
        ownerAccountId: null,
        idempotencyKey: KEY,
      }).success,
    ).toBe(true);
  });

  it('loads the demo profile with nothing but an idempotency key', () => {
    expect(contracts['v1.profile.useDemo'].input.parse({ idempotencyKey: KEY })).toEqual({
      idempotencyKey: KEY,
    });
  });
});

describe('board degradation', () => {
  it('names what is unavailable instead of failing the whole board', () => {
    const { output } = contracts['v1.clocks.getBoard'];
    expect(output.parse({ ...SAMPLE_BOARD, degraded: ['people'] }).degraded).toEqual(['people']);
    expect(output.safeParse({ ...SAMPLE_BOARD, degraded: ['weather'] }).success).toBe(false);
  });
});
