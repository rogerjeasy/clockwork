import type { EntityProfile } from '@clockwork/shared/rules';
import { describe, expect, it } from 'vitest';
import type { ObligationView } from '../obligations/view';
import { DEMO_PROFILE } from '../rules/builtin';
import { obligationEffects, profileChanges } from './changes';

const payments = DEMO_PROFILE.entities[0];
if (!payments) throw new Error('demo profile has no entities');

describe('profileChanges (F1.1 P7)', () => {
  it('lists every entity of a first profile as added', () => {
    expect(profileChanges(null, DEMO_PROFILE)).toEqual([
      { kind: 'profile_named', name: 'Northwind group (demo)' },
      ...DEMO_PROFILE.entities.map((e) => ({ kind: 'entity_added', entityId: e.id, name: e.name })),
    ]);
  });

  it('names the fields that changed on an entity, and entities added or removed', () => {
    const next: EntityProfile = {
      ...DEMO_PROFILE,
      name: 'Northwind',
      entities: [
        {
          ...payments,
          zone: 'Europe/London',
          sectorTags: [...payments.sectorTags].reverse(),
          regulators: {},
          annualTurnoverEur: 1_000_000,
        },
        { ...payments, id: 'northwind-uk', name: 'Northwind UK Ltd' },
      ],
    };
    expect(profileChanges(DEMO_PROFILE, next)).toEqual([
      { kind: 'profile_named', name: 'Northwind' },
      {
        kind: 'entity_changed',
        entityId: payments.id,
        name: payments.name,
        fields: ['zone', 'regulators', 'annualTurnoverEur'],
      },
      { kind: 'entity_added', entityId: 'northwind-uk', name: 'Northwind UK Ltd' },
      {
        kind: 'entity_removed',
        entityId: 'northwind-digital',
        name: 'Northwind Digital Services Ltd',
      },
      { kind: 'entity_removed', entityId: 'northwind-holdings', name: 'Northwind Holdings Inc.' },
    ]);
  });

  it('names a change to the reporting details, such as the LEI or a contact', () => {
    const contact = { name: 'Aoife Byrne', email: 'aoife@example.com', phone: '+353 1 555 0100' };
    const next: EntityProfile = {
      ...DEMO_PROFILE,
      entities: DEMO_PROFILE.entities.map((e) =>
        e.id === payments.id
          ? {
              ...e,
              lei: '529900T8BM49AURSDO55',
              reportingCurrency: 'GBP',
              contacts: { primary: contact },
            }
          : e,
      ),
    };
    expect(profileChanges(DEMO_PROFILE, next)).toEqual([
      {
        kind: 'entity_changed',
        entityId: payments.id,
        name: payments.name,
        fields: ['lei', 'reportingCurrency', 'contacts'],
      },
    ]);
  });

  it('reports closures and nothing else when only they change', () => {
    const next = {
      ...DEMO_PROFILE,
      closures: [{ calendar: 'us-federal' as const, date: '2026-12-24', name: 'Closure' }],
    };
    expect(profileChanges(DEMO_PROFILE, next)).toEqual([{ kind: 'closures_changed' }]);
    expect(profileChanges(DEMO_PROFILE, DEMO_PROFILE)).toEqual([]);
  });
});

const view = (key: string, overrides: Partial<ObligationView> = {}): ObligationView =>
  ({
    key,
    entityId: 'e',
    label: 'Initial notification',
    regime: { id: 'eu-dora', version: '2026.10', name: 'DORA', shortName: 'DORA' },
    state: 'running',
    dueAt: '2026-11-14T05:44:00.000Z',
    ...overrides,
  }) as ObligationView;

describe('obligationEffects (F1.1 P7)', () => {
  it('finds obligations added, removed and whose deadline moved', () => {
    const before = [view('a'), view('b'), view('c')];
    const after = [view('a'), view('b', { dueAt: '2026-11-14T06:44:00.000Z' }), view('d')];
    expect(obligationEffects(before, after, new Set(['c']))).toEqual([
      {
        kind: 'moved',
        key: 'b',
        obligation: after[1],
        from: '2026-11-14T05:44:00.000Z',
        to: '2026-11-14T06:44:00.000Z',
      },
      { kind: 'removed', key: 'c', obligation: before[2], recorded: true },
      { kind: 'added', key: 'd', obligation: after[2] },
    ]);
  });

  it('says a removed obligation with nothing recorded is unrecorded, and an unchanged one nothing', () => {
    const a = view('a');
    expect(obligationEffects([a], [], new Set())).toEqual([
      { kind: 'removed', key: 'a', obligation: a, recorded: false },
    ]);
    expect(obligationEffects([view('a')], [view('a')], new Set())).toEqual([]);
  });
});
