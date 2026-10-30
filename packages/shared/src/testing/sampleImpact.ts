import type { ImpactView } from '../contracts/v1/impact';

/** A valid impact view for contract tests. */
export const SAMPLE_IMPACT: ImpactView = {
  issueKey: 'INC-412',
  generatedAt: '2026-11-14T02:00:00.000Z',
  awarenessAt: '2026-11-14T01:12:00.000Z',
  impact: {
    recorded: { by: 'acc-tomasz', at: '2026-11-14T01:20:00.000Z' },
    services: [
      {
        id: 'auth-gateway',
        name: 'auth-gateway',
        criticality: 'critical',
        dataCategories: ['cardholder'],
        entityIds: ['northwind-payments'],
        customerIds: ['acme'],
      },
    ],
    customers: [
      {
        key: 'acme',
        name: 'Acme Ltd',
        country: 'DE',
        orgId: '4',
        inCatalogue: true,
        viaServiceIds: ['auth-gateway'],
        namedOnIncident: true,
        contracts: [
          {
            id: 'acme-msa',
            noticeHours: 24,
            trigger: 'Security incident affecting Customer Data',
            channel: 'Email to security@acme.example',
            reference: 'MSA §12.3',
            dueAt: '2026-11-15T01:12:00.000Z',
          },
        ],
      },
    ],
    dataCategories: [{ category: 'cardholder', serviceIds: ['auth-gateway'] }],
    entities: [
      {
        id: 'northwind-payments',
        name: 'Northwind Payments Ltd',
        reasons: [{ kind: 'provides', serviceIds: ['auth-gateway'] }],
      },
    ],
    regulators: [
      {
        regimeId: 'eu-dora',
        regimeShortName: 'DORA',
        name: 'Central Bank of Ireland',
        shortName: 'CBI',
        entityIds: ['northwind-payments'],
      },
    ],
    upcoming: [],
    gaps: [],
    summary: {
      services: { total: 1, critical: 1 },
      customers: { total: 1, countries: 1, euMemberStates: 1, countryUnknown: 0 },
      contracts: { total: 1, firstDueAt: '2026-11-15T01:12:00.000Z' },
    },
  },
  catalogue: {
    services: [
      {
        id: 'auth-gateway',
        name: 'auth-gateway',
        criticality: 'critical',
        dataCategories: ['cardholder'],
      },
    ],
    customers: 1,
  },
  people: [{ accountId: 'acc-tomasz', displayName: 'Tomasz Nowak' }],
  access: { canEdit: true, canLoadDemo: false, canTrack: true },
};
