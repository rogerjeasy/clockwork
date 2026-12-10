import type { ImpactCatalogue } from '@clockwork/shared/impact';
import type { EntityProfile } from '@clockwork/shared/rules';
import { describe, expect, it } from 'vitest';
import { BUILTIN_REGIMES, DEMO_CATALOGUE, DEMO_PROFILE } from '../rules/builtin';
import { resolveImpact, type ImpactInput } from './resolve';

const AWARENESS = '2026-11-14T01:12:00.000Z';

const CATALOGUE: ImpactCatalogue = {
  schemaVersion: 1,
  services: [
    {
      id: 'auth-gateway',
      name: 'auth-gateway',
      criticality: 'critical',
      dataCategories: ['personal', 'cardholder'],
      entityIds: ['northwind-payments'],
      customerIds: ['acme', 'bravo'],
    },
    {
      id: 'card-vault',
      name: 'card-vault',
      criticality: 'critical',
      dataCategories: ['cardholder'],
      entityIds: ['northwind-digital'],
      customerIds: ['acme', 'charlie'],
    },
    {
      id: 'reporting',
      name: 'reporting',
      criticality: 'standard',
      dataCategories: [],
      entityIds: ['northwind-payments'],
      customerIds: [],
    },
  ],
  customers: [
    { id: 'acme', name: 'Acme Ltd', country: 'DE', orgId: '4' },
    { id: 'bravo', name: 'Bravo SARL', country: 'FR', orgId: '5' },
    { id: 'charlie', name: 'Charlie Ltd', country: 'GB', orgId: null },
    { id: 'delta', name: 'Delta BV', country: null, orgId: '7' },
  ],
  contracts: [
    {
      id: 'acme-msa',
      customerId: 'acme',
      noticeHours: 24,
      trigger: 'Security incident affecting Customer Data',
      channel: 'Email to security@acme.example',
      reference: 'MSA §12.3',
    },
    {
      id: 'delta-dpa',
      customerId: 'delta',
      noticeHours: 48,
      trigger: 'Personal data breach',
      channel: 'Portal',
      reference: 'DPA §7',
    },
  ],
};

const RECORDED = { by: 'acc-tomasz', at: '2026-11-14T01:20:00.000Z' };

function input(overrides: Partial<ImpactInput> = {}): ImpactInput {
  return {
    catalogue: CATALOGUE,
    profile: DEMO_PROFILE,
    regimes: BUILTIN_REGIMES,
    awarenessAt: AWARENESS,
    affected: {
      services: [
        { id: 'auth-gateway', name: 'auth-gateway' },
        { id: 'card-vault', name: 'card-vault' },
      ],
      ...RECORDED,
    },
    organizations: { status: 'read', organizations: [] },
    ...overrides,
  };
}

const regulatorsOf = (impact: ReturnType<typeof resolveImpact>) =>
  impact.regulators.map((r) => `${r.regimeShortName}:${r.shortName}`);

describe('resolveImpact', () => {
  describe('with no services recorded', () => {
    const impact = resolveImpact(input({ affected: null }));

    it('says so as a gap rather than reporting nothing affected', () => {
      expect(impact.gaps).toContainEqual({ kind: 'no_services_recorded' });
      expect(impact.recorded).toBeNull();
      expect(impact.services).toEqual([]);
    });

    it('treats every entity as affected (ADR-12)', () => {
      expect(impact.entities.map((entity) => [entity.id, entity.reasons])).toEqual([
        ['northwind-payments', [{ kind: 'all_entities' }]],
        ['northwind-digital', [{ kind: 'all_entities' }]],
        ['northwind-holdings', [{ kind: 'all_entities' }]],
      ]);
    });

    it('lists every regulator in scope', () => {
      expect(regulatorsOf(impact)).toEqual([
        'DORA:CBI',
        'GDPR:DPC',
        'UK GDPR:ICO',
        'NIS2:NCSC-IE',
        'SEC:SEC',
      ]);
    });

    it('lists the UK regime as upcoming, from its effective date', () => {
      expect(impact.upcoming).toEqual([
        {
          regimeId: 'uk-fca-pra',
          regimeShortName: 'FCA/PRA',
          effectiveFrom: '2027-03-18',
          entityIds: ['northwind-payments'],
          reason: 'not_in_force',
        },
      ]);
    });
  });

  it('lists no HHS gap for a HIPAA business associate, whose notice goes to the covered entity (ADR-41)', () => {
    const profile: EntityProfile = {
      ...DEMO_PROFILE,
      entities: DEMO_PROFILE.entities.map((entity) =>
        entity.id === 'northwind-holdings'
          ? { ...entity, sectorTags: [...entity.sectorTags, 'hipaa_business_associate'] }
          : entity,
      ),
    };
    const impact = resolveImpact(input({ profile }));
    expect(impact.gaps).not.toContainEqual(expect.objectContaining({ regulator: 'hhs' }));
    expect(regulatorsOf(impact).some((r) => r.startsWith('HIPAA'))).toBe(false);
  });

  it('marks a regime awaiting its rule-making as pending (CIRCIA, ADR-41)', () => {
    const profile: EntityProfile = {
      ...DEMO_PROFILE,
      entities: DEMO_PROFILE.entities.map((entity) =>
        entity.id === 'northwind-holdings'
          ? { ...entity, sectorTags: [...entity.sectorTags, 'circia_covered_entity'] }
          : entity,
      ),
    };
    expect(resolveImpact(input({ profile })).upcoming).toContainEqual({
      regimeId: 'us-circia',
      regimeShortName: 'CIRCIA',
      effectiveFrom: '2022-03-15',
      entityIds: ['northwind-holdings'],
      reason: 'not_in_force',
      pending: true,
    });
  });

  it('counts a recorded but emptied list as no services, keeping who emptied it', () => {
    const impact = resolveImpact(input({ affected: { services: [], ...RECORDED } }));
    expect(impact.gaps).toContainEqual({ kind: 'no_services_recorded' });
    expect(impact.recorded).toEqual(RECORDED);
  });

  describe('with two critical services recorded', () => {
    const impact = resolveImpact(input());

    it('lists the services with who recorded them', () => {
      expect(impact.services.map((service) => service.id)).toEqual(['auth-gateway', 'card-vault']);
      expect(impact.recorded).toEqual(RECORDED);
      expect(impact.summary.services).toEqual({ total: 2, critical: 2 });
    });

    it('reaches each customer once, with every service that reaches it, sorted by name', () => {
      expect(impact.customers.map((c) => [c.key, c.viaServiceIds, c.namedOnIncident])).toEqual([
        ['acme', ['auth-gateway', 'card-vault'], false],
        ['bravo', ['auth-gateway'], false],
        ['charlie', ['card-vault'], false],
      ]);
    });

    it('merges data categories in their catalogue order, with the services holding each', () => {
      expect(impact.dataCategories).toEqual([
        { category: 'personal', serviceIds: ['auth-gateway'] },
        { category: 'cardholder', serviceIds: ['auth-gateway', 'card-vault'] },
      ]);
    });

    it('brings in the providing entities and their listed parent', () => {
      expect(impact.entities.map((entity) => [entity.id, entity.reasons])).toEqual([
        ['northwind-payments', [{ kind: 'provides', serviceIds: ['auth-gateway'] }]],
        ['northwind-digital', [{ kind: 'provides', serviceIds: ['card-vault'] }]],
        [
          'northwind-holdings',
          [{ kind: 'parent_of', entityIds: ['northwind-payments', 'northwind-digital'] }],
        ],
      ]);
    });

    it('counts countries and EU member states; the UK is not one', () => {
      expect(impact.summary.customers).toEqual({
        total: 3,
        countries: 3,
        euMemberStates: 2,
        countryUnknown: 0,
      });
    });

    it('gives each contract a due time from awareness, "if triggered"', () => {
      const acme = impact.customers.find((customer) => customer.key === 'acme');
      expect(acme?.contracts).toEqual([
        {
          id: 'acme-msa',
          noticeHours: 24,
          trigger: 'Security incident affecting Customer Data',
          channel: 'Email to security@acme.example',
          reference: 'MSA §12.3',
          dueAt: '2026-11-15T01:12:00.000Z',
        },
      ]);
      expect(impact.summary.contracts).toEqual({
        total: 1,
        firstDueAt: '2026-11-15T01:12:00.000Z',
      });
    });

    it('has no gaps', () => {
      expect(impact.gaps).toEqual([]);
    });
  });

  it('narrows regulators to the affected entities and their parents', () => {
    const impact = resolveImpact(
      input({
        affected: { services: [{ id: 'reporting', name: 'reporting' }], ...RECORDED },
      }),
    );
    expect(impact.entities.map((entity) => entity.id)).toEqual([
      'northwind-payments',
      'northwind-holdings',
    ]);
    expect(regulatorsOf(impact)).toEqual(['DORA:CBI', 'GDPR:DPC', 'UK GDPR:ICO', 'SEC:SEC']);
  });

  it('merges a regulator shared by several entities into one row', () => {
    const impact = resolveImpact(input());
    const dpc = impact.regulators.filter((r) => r.shortName === 'DPC');
    expect(dpc.map((r) => r.entityIds)).toEqual([['northwind-payments', 'northwind-digital']]);
  });

  it('marks a customer named on the incident that the catalogue knows by its organisation', () => {
    const impact = resolveImpact(
      input({ organizations: { status: 'read', organizations: [{ id: '4', name: 'Acme' }] } }),
    );
    const acme = impact.customers.find((customer) => customer.key === 'acme');
    expect(acme).toMatchObject({ namedOnIncident: true, inCatalogue: true, name: 'Acme Ltd' });
  });

  it('adds a named customer that uses no affected service, with its contracts', () => {
    const impact = resolveImpact(
      input({ organizations: { status: 'read', organizations: [{ id: '7', name: 'Delta' }] } }),
    );
    const delta = impact.customers.find((customer) => customer.key === 'delta');
    expect(delta).toMatchObject({ viaServiceIds: [], namedOnIncident: true });
    expect(delta?.contracts.map((contract) => contract.dueAt)).toEqual([
      '2026-11-16T01:12:00.000Z',
    ]);
    expect(impact.summary.contracts).toEqual({
      total: 2,
      firstDueAt: '2026-11-15T01:12:00.000Z',
    });
  });

  it('reports a catalogue customer whose country is unknown', () => {
    const impact = resolveImpact(
      input({ organizations: { status: 'read', organizations: [{ id: '7', name: 'Delta' }] } }),
    );
    expect(impact.gaps).toContainEqual({
      kind: 'customer_country_unknown',
      customerKeys: ['delta'],
    });
    expect(impact.summary.customers.countryUnknown).toBe(1);
  });

  it('shows an organisation the catalogue lacks, and reports it', () => {
    const impact = resolveImpact(
      input({
        organizations: { status: 'read', organizations: [{ id: '99', name: 'Echo Inc' }] },
      }),
    );
    expect(impact.customers.find((customer) => customer.key === 'org:99')).toEqual({
      key: 'org:99',
      name: 'Echo Inc',
      country: null,
      orgId: '99',
      inCatalogue: false,
      viaServiceIds: [],
      namedOnIncident: true,
      contracts: [],
    });
    expect(impact.gaps).toContainEqual({
      kind: 'organization_not_in_catalogue',
      customerKeys: ['org:99'],
    });
    // Its country is unknown too, but the catalogue gap says what to do about it.
    expect(impact.gaps).not.toContainEqual(
      expect.objectContaining({ kind: 'customer_country_unknown' }),
    );
  });

  it('reports organisations it could not read, and still resolves the services path', () => {
    const impact = resolveImpact(input({ organizations: { status: 'unavailable' } }));
    expect(impact.gaps).toEqual([{ kind: 'organizations_unreadable' }]);
    expect(impact.customers).toHaveLength(3);
  });

  it('keeps a recorded service the catalogue no longer has as a gap, under its recorded name', () => {
    const impact = resolveImpact(
      input({ affected: { services: [{ id: 'legacy-api', name: 'Legacy API' }], ...RECORDED } }),
    );
    expect(impact.services).toEqual([]);
    expect(impact.gaps).toContainEqual({
      kind: 'unknown_service',
      serviceId: 'legacy-api',
      name: 'Legacy API',
    });
  });

  it('reports a service provided by an entity the profile does not have', () => {
    const catalogue: ImpactCatalogue = {
      ...CATALOGUE,
      services: CATALOGUE.services
        .filter((service) => service.id === 'reporting')
        .map((service) => ({ ...service, entityIds: ['northwind-gone'] })),
    };
    const impact = resolveImpact(
      input({
        catalogue,
        affected: { services: [{ id: 'reporting', name: 'reporting' }], ...RECORDED },
      }),
    );
    expect(impact.gaps).toContainEqual({
      kind: 'unknown_entity',
      serviceId: 'reporting',
      entityId: 'northwind-gone',
    });
    expect(impact.entities).toEqual([]);
  });

  it('reports an entity whose regulator for a regime in scope is not set', () => {
    const [payments] = DEMO_PROFILE.entities;
    if (!payments) throw new Error('the demo profile has entities');
    const alone = { ...payments, regulators: {} };
    delete alone.parentId;
    const profile: EntityProfile = { ...DEMO_PROFILE, entities: [alone] };
    const impact = resolveImpact(
      input({
        profile,
        affected: { services: [{ id: 'reporting', name: 'reporting' }], ...RECORDED },
      }),
    );
    expect(impact.gaps).toContainEqual({
      kind: 'regulator_missing',
      entityId: 'northwind-payments',
      regimeId: 'eu-dora',
      regulator: 'dora',
    });
    expect(impact.regulators).toEqual([]);
  });

  it('skips a customer reference the catalogue schema would have refused', () => {
    const catalogue: ImpactCatalogue = {
      ...CATALOGUE,
      services: CATALOGUE.services.map((service) => ({ ...service, customerIds: ['ghost'] })),
    };
    expect(resolveImpact(input({ catalogue })).customers).toEqual([]);
  });

  // DESIGN.md §9 and S4: the story the demo tells. Changing the seed changes this on purpose.
  it('tells the Northwind demo story for INC-412', () => {
    const impact = resolveImpact(
      input({
        catalogue: DEMO_CATALOGUE,
        organizations: { status: 'read', organizations: [] },
      }),
    );
    expect(impact.summary).toEqual({
      services: { total: 2, critical: 2 },
      customers: { total: 12, countries: 6, euMemberStates: 5, countryUnknown: 0 },
      contracts: { total: 3, firstDueAt: '2026-11-15T01:12:00.000Z' },
    });
    expect(impact.dataCategories.map((data) => data.category)).toEqual([
      'personal',
      'cardholder',
      'authentication',
    ]);
    expect(regulatorsOf(impact)).toEqual([
      'DORA:CBI',
      'GDPR:DPC',
      'UK GDPR:ICO',
      'NIS2:NCSC-IE',
      'SEC:SEC',
    ]);
    expect(impact.upcoming.map((regime) => regime.regimeShortName)).toEqual(['FCA/PRA']);
    expect(impact.gaps).toEqual([]);
  });
});
