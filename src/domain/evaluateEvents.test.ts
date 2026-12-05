import type { Regime } from '@clockwork/shared/rules';
import { describe, expect, it } from 'vitest';
import { evaluate, type IncidentRecord } from './evaluate';
import type { Decision } from './obligations/decisions';
import { DEMO_PROFILE, loadRegimes } from './rules/builtin';

// ADR-41: dated events, obligations scoped to an entity's role, and regimes
// awaiting their rule-making. Built on a small regime for the US-listed
// parent of the demo profile, so nothing else in the profile interferes.

const HOLDINGS = 'northwind-holdings';
const AWARE = '2026-11-14T01:12:00.000Z';

const base = {
  id: 'us-test',
  version: '2026.12',
  name: 'Test regime',
  short_name: 'TEST',
  jurisdiction: 'US',
  effective_from: '2020-01-01',
  effective_to: null,
  citations: [{ id: 'law', ref: 'A law', url: 'https://example.gov/law' }],
  applicability: { fact: 'entity.sectorTags', op: 'anyOf', value: ['sec_registrant'] },
  trigger: {
    decision_kind: 'classification',
    outcomes: [
      { id: 'paid', label: 'Payment made', notifiable: true },
      { id: 'not_paid', label: 'Recorded in error', notifiable: false },
    ],
  },
  obligations: [
    {
      kind: 'payment_notice',
      label: 'Notice of payment',
      counterpart: { party: 'Superintendent' },
      owner_role: 'compliance',
      approvals: [],
      clocks: [
        {
          id: 'from_payment',
          anchor: { event: 'decision' },
          duration: { amount: 24, unit: 'hours' },
          citation: 'law',
        },
      ],
    },
  ],
};

function regime(overrides: Record<string, unknown>): Regime {
  const [loaded] = loadRegimes([{ ...base, ...overrides }]);
  if (!loaded) throw new Error('no regime');
  return loaded;
}

const EVENT = regime({
  trigger: {
    ...base.trigger,
    event_time: {
      label: 'When was the payment made?',
      citation: 'law',
      owes_nothing_until_stated: true,
    },
  },
});

const paid = (decidedAt: string, occurredAt: string, outcome = 'paid'): Decision => ({
  id: `d-${decidedAt}`,
  regimeId: 'us-test',
  entityIds: [HOLDINGS],
  kind: 'classification',
  outcome,
  decidedAt,
  decidedBy: 'acc-tomasz',
  occurredAt,
});

function run(regimes: readonly Regime[], overrides: Partial<IncidentRecord> = {}) {
  return evaluate({
    profile: DEMO_PROFILE,
    regimes,
    now: '2026-11-14T06:00:00.000Z',
    incident: {
      awarenessAt: AWARE,
      entityIds: [HOLDINGS],
      decisions: [],
      submissions: [],
      pauses: [],
      extensions: [],
      manualObligations: [],
      ...overrides,
    },
  });
}

describe('evaluate: a regime whose decision records a dated event', () => {
  it('owes and asks nothing until the event is recorded, but can record it', () => {
    const result = run([EVENT]);
    expect(result.obligations).toEqual([]);
    expect(result.upcoming).toEqual([]);
    expect(result.awaitingEvent).toEqual([{ regimeId: 'us-test', entityIds: [HOLDINGS] }]);
  });

  it('counts from the time the payment was made, not the time it was recorded', () => {
    const result = run([EVENT], {
      decisions: [paid('2026-11-14T05:00:00.000Z', '2026-11-14T02:00:00.000Z')],
    });
    const [notice] = result.obligations;
    expect(notice?.dueAt).toBe('2026-11-15T02:00:00.000Z');
    expect(notice?.state).toBe('running');
    expect(result.awaitingEvent).toEqual([]);
  });

  it('keeps a payment recorded in error, then withdrawn, as not required', () => {
    const result = run([EVENT], {
      decisions: [
        paid('2026-11-14T05:00:00.000Z', '2026-11-14T02:00:00.000Z'),
        paid('2026-11-14T05:30:00.000Z', '2026-11-14T05:30:00.000Z', 'not_paid'),
      ],
    });
    expect(result.obligations.map((o) => o.state)).toEqual(['not_required']);
  });

  it('ignores a decision of the wrong kind, so the event still counts as unrecorded', () => {
    const result = run([EVENT], {
      decisions: [{ ...paid('2026-11-14T05:00:00.000Z', AWARE), kind: 'materiality' }],
    });
    expect(result.obligations).toEqual([]);
    expect(result.awaitingEvent).toHaveLength(1);
  });

  it('lists nothing awaiting for a regime without an event', () => {
    expect(run([regime({})]).awaitingEvent).toEqual([]);
  });
});

describe('evaluate: obligations scoped to an entity’s role (45 CFR 164.410)', () => {
  const obligation = base.obligations[0];
  const scoped = (value: string) =>
    regime({
      obligations: [
        {
          ...obligation,
          applies_to: { fact: 'entity.sectorTags', op: 'anyOf', value: [value] },
        },
      ],
    });

  it('owes the obligation where the entity holds the role', () => {
    expect(run([scoped('sec_registrant')]).obligations).toHaveLength(1);
  });

  it('owes nothing where the entity does not', () => {
    expect(run([scoped('hipaa_business_associate')]).obligations).toEqual([]);
  });
});

describe('evaluate: a regime awaiting its rule-making (CIRCIA)', () => {
  const pending = regime({
    obligations: [],
    pending: { text: 'Takes effect with CISA’s final rule.', citation: 'law' },
  });

  it('is upcoming whatever its effective date says, and says what it awaits', () => {
    expect(run([pending]).upcoming).toEqual([
      {
        regimeId: 'us-test',
        name: 'Test regime',
        shortName: 'TEST',
        effectiveFrom: '2020-01-01',
        entityIds: [HOLDINGS],
        reason: 'not_in_force',
        pending: true,
      },
    ]);
  });
});
