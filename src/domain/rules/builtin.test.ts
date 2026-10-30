import { describe, expect, it } from 'vitest';
import { BUILTIN_REGIMES, DEMO_PROFILE, loadProfile, loadRegimes } from './builtin';

describe('built-in regimes', () => {
  it('ships DORA, NIS2, GDPR, SEC and the upcoming UK regime, all valid', () => {
    expect(BUILTIN_REGIMES.map((regime) => `${regime.id}@${regime.version}`)).toEqual([
      'eu-dora@2025.02',
      'eu-nis2@2022.12',
      'eu-gdpr@2016.04',
      'us-sec-8k@2023.12',
      'uk-fca-pra@2027.03',
    ]);
  });

  it('ships a valid Northwind demo profile with a separate NIS2 entity', () => {
    expect(DEMO_PROFILE.entities.map((entity) => entity.id)).toEqual([
      'northwind-payments',
      'northwind-digital',
      'northwind-holdings',
    ]);
  });

  it('refuses to load an invalid regime, naming it and the problem', () => {
    expect(() => loadRegimes([{ id: 'broken' }])).toThrow(/Invalid regime "broken"/);
  });

  it('names an invalid regime that has no id by its position', () => {
    expect(() => loadRegimes([null])).toThrow(/Invalid regime "#0"/);
  });

  it('refuses to load an invalid profile', () => {
    expect(() => loadProfile({ schemaVersion: 2 })).toThrow(/Invalid profile/);
  });
});
