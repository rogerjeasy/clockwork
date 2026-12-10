import type { Entity, Regime } from '@clockwork/shared/rules';
import { describe, expect, it } from 'vitest';
import { BUILTIN_REGIMES, DEMO_PROFILE } from '../rules/builtin';
import { entityReadiness, regulatorSlots } from './readiness';

const NOW = '2026-11-14T02:00:00.000Z';
const regime = (id: string): Regime => {
  const found = BUILTIN_REGIMES.find((candidate) => candidate.id === id);
  if (!found) throw new Error(id);
  return found;
};
const entity = (id: string): Entity => {
  const found = DEMO_PROFILE.entities.find((candidate) => candidate.id === id);
  if (!found) throw new Error(id);
  return found;
};

describe('entityReadiness (F1.1 P10)', () => {
  it('lists the regimes that apply now, those upcoming, and the regulators each needs', () => {
    expect(entityReadiness(entity('northwind-payments'), BUILTIN_REGIMES, NOW)).toEqual({
      entityId: 'northwind-payments',
      applies: ['eu-dora', 'eu-gdpr', 'uk-gdpr'],
      upcoming: [{ regimeId: 'uk-fca-pra', effectiveFrom: '2027-03-18' }],
      regulators: [
        { key: 'dora', regimeIds: ['eu-dora'], set: true },
        { key: 'gdpr', regimeIds: ['eu-gdpr'], set: true },
        { key: 'ico', regimeIds: ['uk-gdpr'], set: true },
      ],
      missing: [],
    });
  });

  it('asks for the regulator a regime reports to when the entity has none', () => {
    const payments = entity('northwind-payments');
    const bare: Entity = { ...payments, regulators: {} };
    const readiness = entityReadiness(bare, BUILTIN_REGIMES, NOW);
    expect(readiness.missing).toEqual(['dora', 'gdpr', 'ico']);
    expect(readiness.regulators.every((slot) => !slot.set)).toBe(true);
  });

  it('says nothing applies to an entity no regime covers', () => {
    const plain: Entity = { ...entity('northwind-holdings'), sectorTags: [] };
    expect(entityReadiness(plain, BUILTIN_REGIMES, NOW)).toMatchObject({
      applies: [],
      upcoming: [],
      regulators: [],
      missing: [],
    });
  });

  it('lists a regime that is in force but models no obligation yet as upcoming, from its date', () => {
    const fca = regime('uk-fca-pra');
    const later = '2027-04-01T09:00:00.000Z';
    expect(entityReadiness(entity('northwind-payments'), [fca], later).upcoming).toEqual([
      { regimeId: 'uk-fca-pra', effectiveFrom: '2027-03-18' },
    ]);
  });
});

describe('entityReadiness for a regime awaiting its rule-making (ADR-41)', () => {
  it('lists CIRCIA as upcoming and pending: its date is the enactment, not a start', () => {
    const covered: Entity = {
      ...entity('northwind-holdings'),
      sectorTags: ['circia_covered_entity'],
    };
    expect(entityReadiness(covered, [regime('us-circia')], NOW).upcoming).toEqual([
      { regimeId: 'us-circia', effectiveFrom: '2022-03-15', pending: true },
    ]);
  });
});

describe('entityReadiness for notices scoped by role (ADR-41)', () => {
  it('asks a HIPAA business associate for no HHS regulator: its notice goes to the covered entity', () => {
    const associate: Entity = {
      ...entity('northwind-holdings'),
      sectorTags: ['hipaa_business_associate'],
      regulators: {},
    };
    expect(entityReadiness(associate, [regime('us-hipaa')], NOW)).toMatchObject({
      applies: ['us-hipaa'],
      regulators: [],
      missing: [],
    });
  });

  it('asks a covered entity for HHS', () => {
    const covered: Entity = {
      ...entity('northwind-holdings'),
      sectorTags: ['hipaa_covered_entity'],
      regulators: {},
    };
    expect(entityReadiness(covered, [regime('us-hipaa')], NOW).missing).toEqual(['hhs']);
  });
});

describe('regulatorSlots', () => {
  it('names each regulator a regime reports to once, skipping named parties', () => {
    const gdpr = regime('eu-gdpr');
    expect(regulatorSlots([gdpr, gdpr])).toEqual([{ key: 'gdpr', regimeIds: ['eu-gdpr'] }]);
  });
});
