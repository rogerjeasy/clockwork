import { describe, expect, it } from 'vitest';
import { BUILTIN_REGIMES, DEMO_PROFILE } from '../../domain/rules/builtin';
import { NotFoundError } from '../../platform/errors';
import { createMemoryProfileStore } from '../../testing/fakes';
import { createRegimeLibrary } from './regimeLibrary';

const NOW = '2026-11-14T04:50:00.000Z';
const library = (profile: typeof DEMO_PROFILE | null = DEMO_PROFILE, now = NOW) =>
  createRegimeLibrary({
    regimes: BUILTIN_REGIMES,
    profiles: createMemoryProfileStore(profile),
    now: () => now,
  });

describe('RegimeLibrary.list (F1.3 L1, L3)', () => {
  it('lists every regime with what it does for the site’s entities', async () => {
    const view = await library().list();
    expect(view.profile).toBe(true);
    expect(view.regimes.map((r) => r.id)).toEqual(BUILTIN_REGIMES.map((r) => r.id));
    const dora = view.regimes.find((r) => r.id === 'eu-dora');
    expect(dora).toMatchObject({
      shortName: 'DORA',
      obligations: 3,
      here: { appliesTo: ['northwind-payments'], upcoming: [] },
    });
    expect(view.regimes.find((r) => r.id === 'uk-fca-pra')?.here).toEqual({
      appliesTo: [],
      upcoming: [{ entityId: 'northwind-payments', effectiveFrom: '2027-03-18' }],
    });
    expect(view.entities.map((e) => e.id)).toEqual(DEMO_PROFILE.entities.map((e) => e.id));
  });

  it('counts a regime in force as applying even before any notice is modelled', async () => {
    const view = await library(DEMO_PROFILE, '2027-06-01T09:00:00.000Z').list();
    expect(view.regimes.find((r) => r.id === 'uk-fca-pra')?.here).toEqual({
      appliesTo: ['northwind-payments'],
      upcoming: [],
    });
  });

  it('says nothing applies before the site has a profile', async () => {
    const view = await library(null).list();
    expect(view.profile).toBe(false);
    expect(view.regimes.every((r) => r.here.appliesTo.length === 0)).toBe(true);
  });
});

describe('RegimeLibrary for a regime awaiting its rule-making (ADR-41)', () => {
  it('names CIRCIA pending, both in the list and for the entities it will cover', async () => {
    const profile = {
      ...DEMO_PROFILE,
      entities: DEMO_PROFILE.entities.map((entity) =>
        entity.id === 'northwind-holdings'
          ? { ...entity, sectorTags: [...entity.sectorTags, 'circia_covered_entity'] }
          : entity,
      ),
    };
    const circia = (await library(profile).list()).regimes.find((r) => r.id === 'us-circia');
    expect(circia).toMatchObject({
      pending: true,
      here: {
        appliesTo: [],
        upcoming: [{ entityId: 'northwind-holdings', effectiveFrom: '2022-03-15', pending: true }],
      },
    });
  });
});

describe('RegimeLibrary.get (F1.3 L2, L4)', () => {
  it('answers one regime’s rule document and what it does here', async () => {
    const view = await library().get('eu-gdpr');
    // The document as text, exactly the rule the engine evaluates (ADR-42).
    expect(JSON.parse(view.document)).toEqual(BUILTIN_REGIMES.find((r) => r.id === 'eu-gdpr'));
    expect(view.here.appliesTo).toEqual(['northwind-payments', 'northwind-digital']);
  });

  it('answers not found for a regime this version does not ship', async () => {
    await expect(library().get('eu-nope')).rejects.toBeInstanceOf(NotFoundError);
  });
});
