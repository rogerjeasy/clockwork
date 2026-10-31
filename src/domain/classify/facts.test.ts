import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { resolveImpact } from '../impact/resolve';
import { BUILTIN_REGIMES, DEMO_CATALOGUE, DEMO_PROFILE } from '../rules/builtin';
import {
  factsHash,
  inputsFor,
  isEntityScoped,
  resolveFacts,
  type EnteredFact,
  type FactKey,
  movesWithClock,
} from './facts';

const AWARENESS = '2026-11-14T01:12:00.000Z';
const NOW = '2026-11-14T02:12:00.000Z';
const sha256 = (input: string) => createHash('sha256').update(input).digest('hex');

const impact = resolveImpact({
  catalogue: DEMO_CATALOGUE,
  profile: DEMO_PROFILE,
  regimes: BUILTIN_REGIMES,
  awarenessAt: AWARENESS,
  affected: {
    services: [
      { id: 'auth-gateway', name: 'auth-gateway' },
      { id: 'card-vault', name: 'card-vault' },
    ],
    by: 'acc-tomasz',
    at: AWARENESS,
  },
  organizations: { status: 'read', organizations: [] },
});

const NEEDED: FactKey[] = [
  { path: 'incident.durationHours', entityId: null },
  { path: 'incident.personalDataAffected', entityId: null },
  { path: 'incident.specialCategoryData', entityId: null },
  { path: 'incident.unauthorisedAccess', entityId: null },
  { path: 'incident.criticalServicesAffected', entityId: 'northwind-payments' },
  { path: 'incident.criticalServicesAffected', entityId: 'northwind-holdings' },
  { path: 'incident.memberStatesAffected', entityId: 'northwind-payments' },
  { path: 'incident.clientsAffected', entityId: 'northwind-payments' },
  { path: 'incident.directFinancialLossPercentOfTurnover', entityId: 'northwind-digital' },
];

const entered = (
  fact: Partial<EnteredFact> & Pick<EnteredFact, 'path' | 'entry'>,
): EnteredFact => ({
  entityId: null,
  note: null,
  by: 'acc-tomasz',
  at: '2026-11-14T01:40:00.000Z',
  ...fact,
});

function resolve(
  enteredFacts: EnteredFact[] = [],
  now = NOW,
  profile = DEMO_PROFILE,
  resolvedAt: string | null = null,
) {
  return resolveFacts({
    awarenessAt: AWARENESS,
    resolvedAt,
    now,
    impact,
    profile,
    entered: enteredFacts,
    needed: NEEDED,
  });
}

const find = (facts: ReturnType<typeof resolve>, path: string, entityId: string | null = null) =>
  facts.find((fact) => fact.path === path && fact.entityId === entityId);

describe('resolveFacts: derived (F2 D7, D15, D17)', () => {
  const facts = resolve();

  it('counts duration so far from awareness, as a lower bound', () => {
    expect(find(facts, 'incident.durationHours')).toMatchObject({
      value: 1,
      bound: 'at_least',
      source: { kind: 'derived', from: 'incident' },
    });
  });

  it('stops counting at resolution: a resolved incident’s duration is exact (review)', () => {
    const resolved = resolve(
      [],
      '2026-11-15T12:00:00.000Z',
      DEMO_PROFILE,
      '2026-11-14T02:12:00.000Z',
    );
    expect(find(resolved, 'incident.durationHours')).toMatchObject({ value: 1, bound: 'exact' });
  });

  it('marks critical functions affected for an entity whose own service is critical', () => {
    expect(find(facts, 'incident.criticalServicesAffected', 'northwind-payments')).toMatchObject({
      value: true,
      bound: 'exact',
      source: { kind: 'derived', from: 'impact' },
    });
  });

  it('leaves it unknown for an entity with no critical service affected, never a derived no', () => {
    expect(find(facts, 'incident.criticalServicesAffected', 'northwind-holdings')).toMatchObject({
      value: null,
      source: { kind: 'unknown', forced: null },
    });
  });

  it('counts the clients and Member States reached through the entity’s services, as lower bounds', () => {
    expect(find(facts, 'incident.clientsAffected', 'northwind-payments')).toMatchObject({
      value: 11,
      bound: 'at_least',
    });
    expect(find(facts, 'incident.memberStatesAffected', 'northwind-payments')).toMatchObject({
      value: 5,
      bound: 'at_least',
    });
  });

  it('reads personal and special category data from the data in scope', () => {
    expect(find(facts, 'incident.personalDataAffected')?.value).toBe(true);
    expect(find(facts, 'incident.specialCategoryData')?.value).toBeNull();
  });

  it('shows only the facts the checklists need, in the order asked', () => {
    expect(facts.map((fact) => `${fact.entityId ?? '-'}|${fact.path}`)).toEqual(
      NEEDED.map((key) => `${key.entityId ?? '-'}|${key.path}`),
    );
  });
});

describe('resolveFacts: what cannot be derived', () => {
  it('leaves everything but duration unknown before any impact is recorded', () => {
    const facts = resolveFacts({
      awarenessAt: AWARENESS,
      resolvedAt: null,
      now: NOW,
      impact: null,
      profile: DEMO_PROFILE,
      entered: [],
      needed: NEEDED,
    });
    expect(facts.filter((fact) => fact.value !== null).map((fact) => fact.path)).toEqual([
      'incident.durationHours',
    ]);
  });

  it('reads health data as personal and special category data', () => {
    const facts = resolveFacts({
      awarenessAt: AWARENESS,
      resolvedAt: null,
      now: NOW,
      impact: { ...impact, dataCategories: [{ category: 'health', serviceIds: ['card-vault'] }] },
      profile: DEMO_PROFILE,
      entered: [],
      needed: NEEDED,
    });
    expect(find(facts, 'incident.personalDataAffected')?.value).toBe(true);
    expect(find(facts, 'incident.specialCategoryData')?.value).toBe(true);
  });

  it('never derives what only a person can know, such as costs', () => {
    const facts = resolveFacts({
      awarenessAt: AWARENESS,
      resolvedAt: null,
      now: NOW,
      impact,
      profile: DEMO_PROFILE,
      entered: [],
      needed: [{ path: 'incident.economicImpactEur', entityId: 'northwind-payments' }],
    });
    expect(facts[0]?.source).toEqual({ kind: 'unknown', forced: null });
  });
});

describe('isEntityScoped', () => {
  it('tells facts about one legal entity from facts about the incident', () => {
    expect(isEntityScoped('incident.economicImpactEur')).toBe(true);
    expect(isEntityScoped('incident.durationHours')).toBe(false);
    expect(isEntityScoped('entity.country')).toBe(false);
  });
});

describe('resolveFacts: entered (F2 D9, D19)', () => {
  it('lets a value someone entered override the derived one, saying who and when', () => {
    const facts = resolve([
      entered({
        path: 'incident.memberStatesAffected',
        entityId: 'northwind-payments',
        entry: { kind: 'value', value: 7 },
        note: 'Branches in PT and IT too',
      }),
    ]);
    expect(find(facts, 'incident.memberStatesAffected', 'northwind-payments')).toEqual({
      path: 'incident.memberStatesAffected',
      entityId: 'northwind-payments',
      value: 7,
      bound: 'exact',
      source: {
        kind: 'entered',
        by: 'acc-tomasz',
        at: '2026-11-14T01:40:00.000Z',
        note: 'Branches in PT and IT too',
        overrides: true,
      },
    });
  });

  it('keeps a forced unknown over a derived value', () => {
    const facts = resolve([
      entered({
        path: 'incident.clientsAffected',
        entityId: 'northwind-payments',
        entry: { kind: 'unknown' },
      }),
    ]);
    expect(find(facts, 'incident.clientsAffected', 'northwind-payments')).toMatchObject({
      value: null,
      source: { kind: 'unknown', forced: { by: 'acc-tomasz', at: '2026-11-14T01:40:00.000Z' } },
    });
  });

  it('returns to the derived value when asked, and the latest entry wins', () => {
    const facts = resolve([
      entered({ path: 'incident.durationHours', entry: { kind: 'value', value: 30 } }),
      entered({
        path: 'incident.durationHours',
        entry: { kind: 'derived' },
        at: '2026-11-14T01:50:00.000Z',
      }),
    ]);
    expect(find(facts, 'incident.durationHours')?.source).toEqual({
      kind: 'derived',
      from: 'incident',
    });
  });

  it('keeps an entry for another entity apart', () => {
    const facts = resolve([
      entered({
        path: 'incident.clientsAffected',
        entityId: 'northwind-digital',
        entry: { kind: 'value', value: 1 },
      }),
    ]);
    expect(find(facts, 'incident.clientsAffected', 'northwind-payments')?.value).toBe(11);
  });

  it('derives the loss as a share of turnover when the profile knows the turnover (D6)', () => {
    const profile = {
      ...DEMO_PROFILE,
      entities: DEMO_PROFILE.entities.map((entity) =>
        entity.id === 'northwind-digital' ? { ...entity, annualTurnoverEur: 20_000_000 } : entity,
      ),
    };
    const facts = resolve(
      [
        entered({
          path: 'incident.directFinancialLossEur',
          entityId: 'northwind-digital',
          entry: { kind: 'value', value: 1_500_000 },
        }),
      ],
      NOW,
      profile,
    );
    expect(
      find(facts, 'incident.directFinancialLossPercentOfTurnover', 'northwind-digital'),
    ).toMatchObject({ value: 7.5, bound: 'exact', source: { kind: 'derived', from: 'profile' } });
  });

  it('keeps the share of turnover unrounded, so 5.004 % stays above 5 % (review)', () => {
    const profile = {
      ...DEMO_PROFILE,
      entities: DEMO_PROFILE.entities.map((entity) =>
        entity.id === 'northwind-digital' ? { ...entity, annualTurnoverEur: 10_000_000 } : entity,
      ),
    };
    const facts = resolve(
      [
        entered({
          path: 'incident.directFinancialLossEur',
          entityId: 'northwind-digital',
          entry: { kind: 'value', value: 500_400 },
        }),
      ],
      NOW,
      profile,
    );
    const share = find(facts, 'incident.directFinancialLossPercentOfTurnover', 'northwind-digital');
    expect(share?.value).toBeGreaterThan(5);
  });
});

describe('factsHash (F2 D16)', () => {
  it('does not move as time passes, so confirming never fails because a minute went by', () => {
    const later = resolve([], '2026-11-14T05:00:00.000Z');
    expect(factsHash(resolve(), AWARENESS, sha256)).toBe(factsHash(later, AWARENESS, sha256));
  });

  it('moves when a reviewed fact changes', () => {
    const changed = resolve([
      entered({ path: 'incident.unauthorisedAccess', entry: { kind: 'value', value: 'none' } }),
    ]);
    expect(factsHash(changed, AWARENESS, sha256)).not.toBe(factsHash(resolve(), AWARENESS, sha256));
  });

  it('moves when the awareness instant the duration counts from moves', () => {
    expect(factsHash(resolve(), '2026-11-14T00:00:00.000Z', sha256)).not.toBe(
      factsHash(resolve(), AWARENESS, sha256),
    );
  });
});

describe('inputsFor', () => {
  it('gives an entity its own facts, the incident’s, and which are lower bounds', () => {
    const payments = DEMO_PROFILE.entities.find((entity) => entity.id === 'northwind-payments');
    if (!payments) throw new Error('demo profile has payments');
    const inputs = inputsFor(payments, resolve());
    expect(inputs.entity['entity.sectorTags']).toContain('payment_institution');
    expect(inputs.facts['incident.criticalServicesAffected']).toBe(true);
    expect(inputs.facts['incident.personalDataAffected']).toBe(true);
    expect(inputs.facts['incident.specialCategoryData']).toBeUndefined();
    expect([...inputs.lowerBounds]).toEqual([
      'incident.durationHours',
      'incident.memberStatesAffected',
      'incident.clientsAffected',
    ]);
  });
});

describe('movesWithClock', () => {
  it('is true only for a duration Clockwork derives from awareness, not one a person entered', () => {
    const derived = { kind: 'derived', from: 'incident' } as const;
    const entered = {
      kind: 'entered',
      by: 'a',
      at: '2026-11-14T02:00:00.000Z',
      note: null,
      overrides: true,
    } as const;
    expect(movesWithClock({ path: 'incident.durationHours', source: derived })).toBe(true);
    expect(movesWithClock({ path: 'incident.durationHours', source: entered })).toBe(false);
    expect(movesWithClock({ path: 'incident.downtimeHours', source: derived })).toBe(false);
  });
});
