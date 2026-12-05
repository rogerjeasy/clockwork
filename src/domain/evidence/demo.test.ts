import { describe, expect, it } from 'vitest';
import type { DemoMark, RecordChange } from './changes';
import { demoMarkOf } from './demo';

const MARK: DemoMark = {
  story: 'northwind',
  role: 'live',
  requestedBy: 'acc-admin',
  at: '2026-12-05T10:00:00.000Z',
};
const services: RecordChange = {
  kind: 'impact_services',
  services: [],
  reason: null,
  by: 'acc-app',
  at: MARK.at,
};

describe('demoMarkOf (F12)', () => {
  it('finds the demo mark anywhere in the chain', () => {
    expect(
      demoMarkOf([{ change: services }, { change: { kind: 'demo_marked', demo: MARK } }]),
    ).toEqual(MARK);
  });

  it('is null for a real incident, and ignores events this version cannot read', () => {
    expect(demoMarkOf([{ change: services }, { change: null }])).toBeNull();
    expect(demoMarkOf([])).toBeNull();
  });
});
