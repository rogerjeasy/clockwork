import { describe, expect, it } from 'vitest';
import { enteredFactsOf } from './entered';
import type { EnteredFact } from './facts';

const downtime: EnteredFact = {
  path: 'incident.downtimeHours',
  entityId: 'northwind-payments',
  entry: { kind: 'value', value: 3 },
  note: null,
  by: 'acc-tomasz',
  at: '2026-11-14T01:40:00.000Z',
};

describe('enteredFactsOf', () => {
  it('lists the facts people entered, oldest first, and nothing else', () => {
    expect(
      enteredFactsOf([
        { kind: 'fact', fact: downtime },
        { kind: 'resume', pauseId: 'p', obligationKey: 'k', resumedAt: '2026-11-14T01:41:00.000Z' },
      ]),
    ).toEqual([downtime]);
  });
});
