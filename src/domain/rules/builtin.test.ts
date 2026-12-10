import { describe, expect, it } from 'vitest';
import {
  BUILTIN_REGIMES,
  BUILTIN_TEMPLATES,
  DEMO_CATALOGUE,
  DEMO_LINKS,
  DEMO_PROFILE,
  loadCatalogue,
  loadProfile,
  loadRegimes,
  loadTemplates,
  templateReportFor,
} from './builtin';

describe('built-in regimes', () => {
  it('ships DORA, NIS2, GDPR, SEC, the upcoming UK regime, the US and the international regimes, all valid', () => {
    expect(BUILTIN_REGIMES.map((regime) => `${regime.id}@${regime.version}`)).toEqual([
      'eu-dora@2026.12',
      'eu-nis2@2026.12',
      'eu-gdpr@2026.10',
      'uk-gdpr@2026.12',
      'us-sec-8k@2026.10',
      'uk-fca-pra@2027.03',
      'us-nydfs-500@2026.12',
      'us-nydfs-500-17c@2026.12',
      'us-hipaa@2026.12',
      'us-circia@2026.12',
      // International regimes (ADR-42).
      'uk-nis-oes@2026.12',
      'uk-nis-rdsp@2026.12',
      'ca-osfi@2026.12',
      'sg-mas@2026.12',
      'in-cert-in@2026.12',
      'au-soci@2026.12',
      'au-ransomware@2026.12',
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

describe('BUILTIN_TEMPLATES (F5 D2)', () => {
  it('has a notice for every obligation a shipped regime creates, and for hand-added ones', () => {
    const missing = BUILTIN_REGIMES.flatMap((regime) =>
      regime.obligations
        .filter((o) => templateReportFor(BUILTIN_TEMPLATES, regime.id, o.kind) === null)
        .map((o) => `${regime.id}:${o.kind}`),
    );
    expect(missing).toEqual([]);
    expect(templateReportFor(BUILTIN_TEMPLATES, 'manual', 'manual')?.report.id).toBe('notice');
  });

  it('keeps the law’s numbering and the reports each field belongs to', () => {
    const dora = templateReportFor(BUILTIN_TEMPLATES, 'eu-dora', 'initial');
    expect(dora?.template.version).toBe('2026.10');
    expect(dora?.report.fields.find((f) => f.field === '2.3')?.required).toBe('mandatory');
    expect(dora?.report.fields.find((f) => f.field === '4.6')?.required).toBe('optional');
  });

  it('refuses a template that does not validate, naming it when it can', () => {
    expect(() => loadTemplates([{ regime: 'x' }])).toThrow(/Invalid template "x"/);
    expect(() => loadTemplates(['not a template'])).toThrow(/Invalid template "\?"/);
  });

  it('refuses a template whose parts do not fit together', () => {
    const [dora] = BUILTIN_TEMPLATES;
    const broken = {
      ...dora,
      reports: [
        {
          id: 'r',
          label: 'R',
          obligation_kinds: ['k'],
          fields: [{ field: 'nope', required: 'mandatory' }],
        },
      ],
    };
    expect(() => loadTemplates([broken])).toThrow(/lists field nope/);
  });

  it('finds no notice for a regime or kind it does not know', () => {
    expect(templateReportFor(BUILTIN_TEMPLATES, 'eu-dora', 'unknown')).toBeNull();
    expect(templateReportFor(BUILTIN_TEMPLATES, 'nowhere', 'initial')).toBeNull();
  });
});
