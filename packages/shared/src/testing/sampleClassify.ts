import type { ClassifyView } from '../contracts/v1/classify';

const RTS = 'https://eur-lex.europa.eu/eli/reg_del/2024/1772/oj';

/** A valid Classify view for contract tests. */
export const SAMPLE_CLASSIFY: ClassifyView = {
  issueKey: 'INC-412',
  generatedAt: '2026-11-14T01:44:00.000Z',
  awarenessAt: '2026-11-14T01:12:00.000Z',
  factsHash: 'a'.repeat(64),
  entities: [{ id: 'northwind-payments', name: 'Northwind Payments Ltd' }],
  facts: [
    {
      path: 'incident.criticalServicesAffected',
      entityId: 'northwind-payments',
      value: true,
      bound: 'exact',
      source: { kind: 'derived', from: 'impact' },
    },
    {
      path: 'incident.downtimeHours',
      entityId: 'northwind-payments',
      value: null,
      bound: 'exact',
      source: { kind: 'unknown', forced: null },
    },
  ],
  regimes: [
    {
      regimeId: 'eu-dora',
      version: '2026.10',
      name: 'DORA major ICT-related incident reporting',
      shortName: 'DORA',
      decisionKind: 'classification',
      reading: null,
      notes: [],
      tests: [
        {
          id: 'critical_services',
          label: 'Critical services affected',
          citation: { ref: 'CDR (EU) 2024/1772 Art. 6', url: RTS },
        },
      ],
      assessments: [
        {
          entityId: 'northwind-payments',
          verdict: 'unknown',
          suggestedOutcome: null,
          pointsTowards: [],
          missingFacts: [{ path: 'incident.downtimeHours', entityId: 'northwind-payments' }],
          tests: [
            {
              id: 'critical_services',
              status: 'met',
              facts: ['incident.criticalServicesAffected'],
            },
          ],
        },
      ],
      decision: null,
      outcomes: [
        {
          id: 'major',
          label: 'Major ICT-related incident',
          notifiable: true,
          starts: [
            {
              obligationKey: 'northwind-payments:eu-dora:initial',
              entityId: 'northwind-payments',
              label: 'Initial notification',
              counterpart: 'Central Bank of Ireland',
              dueAt: '2026-11-14T05:44:00.000Z',
            },
          ],
        },
        {
          id: 'not_major',
          label: 'Not a major ICT-related incident',
          notifiable: false,
          starts: [],
        },
      ],
    },
  ],
  people: [],
  access: { canEnterFacts: true, decisionKinds: ['classification', 'materiality', 'data_risk'] },
};
