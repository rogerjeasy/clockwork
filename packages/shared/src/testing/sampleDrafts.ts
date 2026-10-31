import type { DraftsView } from '../contracts/v1/drafts';

/** A valid drafts view for contract tests: DORA's initial notification, one field shown. */
export const SAMPLE_DRAFTS: DraftsView = {
  issueKey: 'INC-412',
  generatedAt: '2026-11-14T04:50:00.000Z',
  obligations: [
    {
      key: 'northwind-payments:eu-dora:initial',
      title: 'DORA · Initial notification',
      counterpart: 'CBI',
      entityName: 'Northwind Payments Ltd',
      state: 'due_soon',
      dueAt: '2026-11-14T05:44:00.000Z',
      awaitingDecision: false,
      hasTemplate: true,
      latestVersion: 1,
    },
  ],
  selected: {
    obligationKey: 'northwind-payments:eu-dora:initial',
    template: {
      regime: 'eu-dora',
      version: '2026.10',
      name: 'DORA major ICT-related incident report',
      report: { id: 'initial', label: 'Initial notification' },
      citation: {
        ref: 'Commission Implementing Regulation (EU) 2025/302, Annexes I and II',
        url: 'https://eur-lex.europa.eu/eli/reg_impl/2025/302/oj',
      },
    },
    fields: [
      {
        id: '2.6',
        label: 'Materiality thresholds for the classification criterion ‘Geographical spread’',
        description: 'EEA Member States impacted by the major ICT-related incident.',
        type: 'country_list',
        contact: false,
        guidance: null,
        required: 'conditional',
        condition: 'When the geographical spread criterion is met.',
        value: ['IE', 'DE'],
        origin: 'filled',
        sources: [
          { path: 'impact.memberStates', label: 'EU Member States affected', supplyAt: 'impact' },
        ],
        missing: [],
        lookAt: [],
        changedSince: null,
        findings: [],
      },
    ],
    version: {
      number: 1,
      savedAt: '2026-11-14T03:00:00.000Z',
      savedBy: 'acc-tomasz',
      contentHash: 'a'.repeat(64),
    },
    versions: [
      {
        number: 1,
        savedAt: '2026-11-14T03:00:00.000Z',
        savedBy: 'acc-tomasz',
        contentHash: 'a'.repeat(64),
      },
    ],
  },
  people: [{ accountId: 'acc-tomasz', displayName: 'Tomasz Nowak' }],
};
