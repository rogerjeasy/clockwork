import type { Entity, Regime } from '@clockwork/shared/rules';
import { describe, expect, it } from 'vitest';
import type { Decision } from '../obligations/decisions';
import { BUILTIN_REGIMES, DEMO_PROFILE } from '../rules/builtin';
import { assessRecurring, sameRootCause, type PastIncident, type RecurringFact } from './recurring';

const regime = (id: string): Regime => {
  const found = BUILTIN_REGIMES.find((candidate) => candidate.id === id);
  if (!found) throw new Error(id);
  return found;
};
const DORA = regime('eu-dora');
const PAYMENTS = DEMO_PROFILE.entities.find((entity) => entity.id === 'northwind-payments');
if (!PAYMENTS) throw new Error('northwind-payments');
const P = PAYMENTS.id;

const NOW = '2026-11-14T01:44:00.000Z';
const AWARE = '2026-11-14T01:12:00.000Z';

const fact = (
  path: string,
  value: RecurringFact['value'],
  entityId: string | null = null,
  bound: RecurringFact['bound'] = 'exact',
): RecurringFact => ({ path, entityId, value, bound });

const ROOT = fact('incident.apparentRootCause', 'PRB-12 card switch failover');

// Not major alone: critical services hit, 6 % of clients, 13 hours.
const CURRENT_FACTS: readonly RecurringFact[] = [
  ROOT,
  fact('incident.criticalServicesAffected', true, P),
  fact('incident.clientsAffectedPercent', 6, P),
  fact('incident.durationHours', 13),
];

const decided = (
  outcome: string,
  facts: readonly RecurringFact[] | null,
  overrides: Partial<Decision> = {},
): Decision => ({
  id: `d-${outcome}`,
  regimeId: 'eu-dora',
  entityIds: [P],
  kind: 'classification',
  outcome,
  decidedAt: '2026-09-02T10:00:00.000Z',
  decidedBy: 'acc-tomasz',
  ...(facts && {
    basis: {
      factsHash: 'a'.repeat(64),
      awarenessAt: '2026-09-02T08:00:00.000Z',
      regimeVersion: '2026.12',
      reviewed: true,
      facts: facts.map((item) => ({ ...item, source: { kind: 'unknown', forced: null } })),
      assessments: [],
    },
  }),
  ...overrides,
});

const past = (overrides: Partial<PastIncident> = {}): PastIncident => ({
  issueKey: 'INC-301',
  awarenessAt: '2026-09-02T08:00:00.000Z',
  rootCause: 'prb-12  Card switch failover ',
  decisions: [
    decided('not_major', [
      fact('incident.criticalServicesAffected', true, P),
      fact('incident.clientsAffectedPercent', 5, P),
      fact('incident.durationHours', 12),
    ]),
  ],
  ...overrides,
});

const run = (
  others: readonly PastIncident[],
  options: {
    readonly facts?: readonly RecurringFact[];
    readonly decisions?: readonly Decision[];
    readonly entities?: readonly Entity[];
    readonly regime?: Regime;
  } = {},
) =>
  assessRecurring({
    regime: options.regime ?? DORA,
    entities: options.entities ?? [PAYMENTS],
    current: {
      issueKey: 'INC-412',
      awarenessAt: AWARE,
      facts: options.facts ?? CURRENT_FACTS,
      decisions: options.decisions ?? [],
    },
    others,
    now: NOW,
  });

const entityOf = (result: ReturnType<typeof run>) => {
  const [first] = result?.entities ?? [];
  if (!first) throw new Error('no entity');
  return first;
};

describe('assessRecurring (DORA RTS 2024/1772 Art. 8(2), ADR-54)', () => {
  it('assesses nothing for a regime without a recurring rule', () => {
    expect(run([], { regime: regime('eu-gdpr') })).toBeNull();
  });

  it('asks for the apparent root cause before it can compare incidents', () => {
    const result = run([past()], { facts: CURRENT_FACTS.filter((item) => item !== ROOT) });
    expect(result).toMatchObject({ regimeId: 'eu-dora', outcome: 'major', rootCause: null });
    expect(result?.entities).toEqual([]);
  });

  it('needs at least two occurrences: this incident alone is too few', () => {
    expect(entityOf(run([]))).toEqual({
      entityId: P,
      status: 'too_few',
      occurrences: [{ issueKey: 'INC-412', awarenessAt: AWARE }],
    });
  });

  it('meets the criteria together that neither met alone', () => {
    const result = run([past()]);
    expect(result?.rootCause).toBe('PRB-12 card switch failover');
    expect(result?.windowStart).toBe('2026-05-14T01:44:00.000Z');
    const entity = entityOf(result);
    if (entity.status !== 'assessed') throw new Error(entity.status);
    expect(entity.occurrences.map((item) => item.issueKey)).toEqual(['INC-301', 'INC-412']);
    expect(entity.assessment.verdict).toBe('met');
    expect(entity.assessment.suggestedOutcome).toBe('major');
    expect(entity.facts).toEqual(
      expect.arrayContaining([
        fact('incident.clientsAffectedPercent', 11, P),
        fact('incident.durationHours', 25),
        fact('incident.criticalServicesAffected', true, P),
      ]),
    );
  });

  it('finds them not major together when everything is known and short of the thresholds', () => {
    const known = [
      fact('incident.criticalServicesAffected', true, P),
      fact('incident.supervisedServicesAffected', false, P),
      fact('incident.unauthorisedAccess', 'none'),
      fact('incident.maliciousIntent', 'none'),
      fact('incident.clientsAffectedPercent', 1, P),
      fact('incident.clientsAffected', 10, P),
      fact('incident.counterpartiesAffectedPercent', 0, P),
      fact('incident.transactionsAffectedPercent', 0, P),
      fact('incident.transactionValueAffectedPercent', 0, P),
      fact('incident.relevantClientsAffected', false, P),
      fact('incident.reputationalImpact', [], P),
      fact('incident.durationHours', 1),
      fact('incident.downtimeHours', 0, P),
      fact('incident.memberStatesAffected', 1, P),
      fact('incident.dataImpact', []),
      fact('incident.dataImpactAdverse', false),
      fact('incident.economicImpactEur', 10, P),
    ];
    const entity = entityOf(
      run([past({ decisions: [decided('not_major', known)] })], { facts: [ROOT, ...known] }),
    );
    if (entity.status !== 'assessed') throw new Error(entity.status);
    // Member States stay open, as two incidents in one State each may be in two.
    expect(entity.assessment.tests.filter((t) => t.status === 'unknown').map((t) => t.id)).toEqual([
      'geography',
    ]);
    expect(entity.assessment.verdict).toBe('not_met');
    expect(entity.facts).toContainEqual(fact('incident.memberStatesAffected', 1, P, 'at_least'));
  });

  it('counts what an incident without a recorded basis adds as unknown: totals are lower bounds', () => {
    const entity = entityOf(run([past({ decisions: [decided('not_major', null)] })]));
    if (entity.status !== 'assessed') throw new Error(entity.status);
    expect(entity.facts).toContainEqual(fact('incident.clientsAffectedPercent', 6, P, 'at_least'));
    expect(entity.facts).not.toContainEqual(
      expect.objectContaining({ path: 'incident.supervisedServicesAffected' }),
    );
    expect(entity.assessment.verdict).toBe('unknown');
  });

  it.each<[string, PastIncident]>([
    ['another root cause', past({ rootCause: 'PRB-99 expired certificate' })],
    ['no root cause', past({ rootCause: null })],
    ['an incident older than six months', past({ awarenessAt: '2026-05-14T01:43:59.000Z' })],
    ['an incident after now', past({ awarenessAt: '2026-11-14T01:45:00.000Z' })],
    ['an incident decided major alone', past({ decisions: [decided('major', [])] })],
    ['an incident not yet decided', past({ decisions: [] })],
    [
      'a decision on another regime',
      past({ decisions: [decided('not_major', [], { regimeId: 'eu-nis2' })] }),
    ],
    [
      'a decision for another entity',
      past({ decisions: [decided('not_major', [], { entityIds: ['northwind-digital'] })] }),
    ],
    [
      'an incident reclassified major',
      past({
        decisions: [
          decided('not_major', []),
          decided('major', [], { decidedAt: '2026-09-03T10:00:00.000Z' }),
        ],
      }),
    ],
    ['this incident itself', past({ issueKey: 'INC-412' })],
  ])('leaves out %s', (_label, other) => {
    expect(entityOf(run([other])).status).toBe('too_few');
  });

  it('counts an incident first decided major, then not major, by its latest decision', () => {
    const other = past({
      decisions: [
        decided('major', []),
        decided('not_major', [], { decidedAt: '2026-09-03T10:00:00.000Z' }),
      ],
    });
    expect(entityOf(run([other])).status).toBe('assessed');
  });

  it('counts an incident at the very start of the six months', () => {
    expect(entityOf(run([past({ awarenessAt: '2026-05-14T01:44:00.000Z' })])).status).toBe(
      'assessed',
    );
  });

  it('leaves out microenterprises and entities under the simplified framework (Art. 16(1))', () => {
    for (const tag of ['microenterprise', 'simplified_ict_framework']) {
      const small = { ...PAYMENTS, sectorTags: [...PAYMENTS.sectorTags, tag] };
      expect(entityOf(run([past()], { entities: [small] }))).toEqual({
        entityId: P,
        status: 'excluded',
      });
    }
  });

  it('does not pair this incident with newer ones when it is itself older than six months', () => {
    const result = assessRecurring({
      regime: DORA,
      entities: [PAYMENTS],
      current: {
        issueKey: 'INC-120',
        awarenessAt: '2026-05-14T01:43:59.000Z',
        facts: CURRENT_FACTS,
        decisions: [],
      },
      others: [past()],
      now: NOW,
    });
    expect(result?.entities).toEqual([{ entityId: P, status: 'out_of_window' }]);
  });

  it('does not combine an incident that is already major on its own', () => {
    const entity = entityOf(run([past()], { decisions: [decided('major', [])] }));
    expect(entity).toEqual({ entityId: P, status: 'major_alone' });
  });

  describe('combining facts', () => {
    const combined = (path: string, values: readonly RecurringFact['value'][], entity = true) => {
      const [first, ...rest] = values.map((value) => fact(path, value, entity ? P : null));
      const others = rest.map((item, index) =>
        past({
          issueKey: `INC-${String(300 + index)}`,
          decisions: [decided('not_major', item.value === null ? [] : [item])],
        }),
      );
      const result = entityOf(run(others, { facts: [ROOT, ...(first ? [first] : [])] }));
      if (result.status !== 'assessed') throw new Error(result.status);
      return result.facts.find((item) => item.path === path);
    };

    it('takes yes when any incident says yes, and no only when every one says no', () => {
      expect(combined('incident.criticalServicesAffected', [false, true])?.value).toBe(true);
      expect(combined('incident.criticalServicesAffected', [false, false])?.value).toBe(false);
      expect(combined('incident.criticalServicesAffected', [false, null])).toBeUndefined();
    });

    it('adds amounts, and caps a percentage at 100', () => {
      expect(combined('incident.economicImpactEur', [60_000, 50_000])).toEqual(
        fact('incident.economicImpactEur', 110_000, P),
      );
      expect(combined('incident.clientsAffectedPercent', [70, 50])?.value).toBe(100);
      expect(combined('incident.economicImpactEur', [null, null])).toBeUndefined();
    });

    it('counts Member States as at least the most any incident saw', () => {
      expect(combined('incident.memberStatesAffected', [1, 3])).toEqual(
        fact('incident.memberStatesAffected', 3, P, 'at_least'),
      );
    });

    it('keeps a count the evidence gave as "at least" a lower bound', () => {
      const atLeast = fact('incident.clientsAffected', 40, P, 'at_least');
      const result = entityOf(
        run(
          [past({ decisions: [decided('not_major', [fact('incident.clientsAffected', 5, P)])] })],
          {
            facts: [ROOT, atLeast],
          },
        ),
      );
      if (result.status !== 'assessed') throw new Error(result.status);
      expect(result.facts).toContainEqual(fact('incident.clientsAffected', 45, P, 'at_least'));
    });

    it('gathers every choice seen, as at least these when one incident is unknown', () => {
      expect(combined('incident.reputationalImpact', [['complaints'], ['media']])).toEqual(
        fact('incident.reputationalImpact', ['complaints', 'media'], P),
      );
      expect(combined('incident.dataImpact', [['availability'], null], false)).toEqual(
        fact('incident.dataImpact', ['availability'], null, 'at_least'),
      );
      expect(combined('incident.unauthorisedAccess', ['none', 'confirmed'], false)).toEqual(
        fact('incident.unauthorisedAccess', ['none', 'confirmed'], null),
      );
      expect(combined('incident.unauthorisedAccess', ['none', 'none'], false)).toEqual(
        fact('incident.unauthorisedAccess', ['none'], null),
      );
    });
  });
});

describe('sameRootCause', () => {
  it('ignores case and spacing, and nothing else', () => {
    expect(sameRootCause(' PRB-12  card ', 'prb-12 CARD')).toBe(true);
    expect(sameRootCause('PRB-12', 'PRB-13')).toBe(false);
  });
});
