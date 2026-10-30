import type { RegimeInput } from '../rules/regime';

/** A valid DORA-like regime document for rule tests; each call returns a fresh copy. */
export function sampleRegime(): RegimeInput {
  return {
    id: 'eu-dora',
    version: '2025.02',
    name: 'DORA major ICT-related incident reporting',
    short_name: 'DORA',
    jurisdiction: 'EU',
    effective_from: '2025-01-17',
    effective_to: null,
    citations: [
      {
        id: 'art19',
        ref: 'Regulation (EU) 2022/2554 Art. 19(4)',
        url: 'https://eur-lex.europa.eu/eli/reg/2022/2554/oj',
      },
      {
        id: 'rts5',
        ref: 'CDR (EU) 2025/301 Art. 5',
        url: 'https://eur-lex.europa.eu/eli/reg_del/2025/301/oj',
      },
    ],
    applicability: {
      all: [
        { fact: 'entity.sectorTags', op: 'anyOf', value: ['payment_institution'] },
        { fact: 'entity.jurisdictions', op: 'anyOf', value: ['EU'] },
      ],
    },
    trigger: {
      decision_kind: 'classification',
      outcomes: [
        { id: 'major', label: 'Major ICT-related incident', notifiable: true },
        { id: 'not_major', label: 'Not major', notifiable: false },
      ],
    },
    obligations: [
      {
        kind: 'initial',
        label: 'Initial notification',
        counterpart: { regulator: 'dora' },
        owner_role: 'compliance',
        approvals: ['legal'],
        due: 'earliest',
        clocks: [
          {
            id: 'from_classification',
            anchor: { event: 'decision' },
            duration: { amount: 4, unit: 'hours' },
            citation: 'rts5',
          },
          {
            id: 'from_awareness',
            anchor: { event: 'awareness' },
            duration: { amount: 24, unit: 'hours' },
            backstop: true,
            citation: 'rts5',
          },
        ],
      },
      {
        kind: 'intermediate',
        label: 'Intermediate report',
        counterpart: { regulator: 'dora' },
        owner_role: 'compliance',
        approvals: ['legal'],
        clocks: [
          {
            id: 'from_initial',
            anchor: { event: 'submission', of: 'initial' },
            duration: { amount: 72, unit: 'hours' },
            citation: 'rts5',
          },
        ],
      },
    ],
  };
}
