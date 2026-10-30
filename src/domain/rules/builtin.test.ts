import { describe, expect, it } from 'vitest';
import {
  BUILTIN_REGIMES,
  DEMO_CATALOGUE,
  DEMO_LINKS,
  DEMO_PROFILE,
  loadCatalogue,
  loadProfile,
  loadRegimes,
} from './builtin';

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

  it('places both Irish subsidiaries under the NASDAQ-listed parent', () => {
    expect(DEMO_PROFILE.entities.map((entity) => [entity.id, entity.parentId])).toEqual([
      ['northwind-payments', 'northwind-holdings'],
      ['northwind-digital', 'northwind-holdings'],
      ['northwind-holdings', undefined],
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

describe('demo impact catalogue', () => {
  const entityIds = new Set(DEMO_PROFILE.entities.map((entity) => entity.id));

  it('describes the four Northwind services, twelve customers and three contracts', () => {
    expect(DEMO_CATALOGUE.services.map((service) => service.id)).toEqual([
      'auth-gateway',
      'card-vault',
      'merchant-portal',
      'reporting',
    ]);
    expect(DEMO_CATALOGUE.customers).toHaveLength(12);
    expect(DEMO_CATALOGUE.contracts.map((contract) => contract.noticeHours)).toEqual([24, 24, 48]);
  });

  it('names only entities the demo profile has', () => {
    for (const service of DEMO_CATALOGUE.services) {
      for (const id of service.entityIds) expect(entityIds).toContain(id);
    }
  });

  it('starts with no JSM organisations; the seed links them as it creates them', () => {
    expect(DEMO_CATALOGUE.customers.every((customer) => customer.orgId === null)).toBe(true);
  });

  it('links the demo incident to services and a customer the catalogue has', () => {
    const services = DEMO_CATALOGUE.services.map((service) => service.id);
    for (const id of DEMO_LINKS.serviceIds) expect(services).toContain(id);
    expect(DEMO_CATALOGUE.customers.map((c) => c.id)).toContain(DEMO_LINKS.namedCustomerId);
  });

  it('refuses to load an invalid catalogue', () => {
    expect(() => loadCatalogue({ schemaVersion: 1 })).toThrow(/Invalid impact catalogue/);
  });
});
