import { describe, expect, it } from 'vitest';
import { SAMPLE_CLASSIFY } from '../testing/sampleClassify';
import { contracts } from './all';

const KEY = '0f8fad5b-d9cb-469f-a165-70867728950e';
const record = contracts['v1.facts.record'].input;

describe('v1.classify.get', () => {
  it('takes nothing: the incident comes from the context', () => {
    expect(contracts['v1.classify.get'].input.safeParse({}).success).toBe(true);
    expect(contracts['v1.classify.get'].input.safeParse({ issueKey: 'INC-1' }).success).toBe(false);
  });

  it('answers with facts, their hash and each regime’s assessment', () => {
    expect(contracts['v1.classify.get'].output.safeParse(SAMPLE_CLASSIFY).success).toBe(true);
  });
});

describe('v1.classify.recurring (ADR-54)', () => {
  const contract = contracts['v1.classify.recurring'];
  it('takes nothing: the incident comes from the context', () => {
    expect(contract.input.safeParse({}).success).toBe(true);
    expect(contract.input.safeParse({ issueKey: 'INC-1' }).success).toBe(false);
  });

  it('answers with each regime that counts recurring incidents and each entity’s assessment', () => {
    const view = {
      issueKey: 'INC-412',
      generatedAt: '2026-11-14T01:44:00.000Z',
      capped: false,
      regimes: [
        {
          regimeId: 'eu-dora',
          shortName: 'DORA',
          outcome: 'major',
          outcomeLabel: 'Major ICT-related incident',
          rootCause: 'PRB-12 card switch failover',
          windowStart: '2026-05-14T01:44:00.000Z',
          windowMonths: 6,
          minOccurrences: 2,
          citation: { ref: 'CDR (EU) 2024/1772 Art. 8(2)', url: 'https://eur-lex.europa.eu/' },
          entities: [
            {
              entityId: 'northwind-payments',
              status: 'assessed',
              occurrences: [
                { issueKey: 'INC-301', awarenessAt: '2026-09-02T08:00:00.000Z' },
                { issueKey: 'INC-412', awarenessAt: '2026-11-14T01:12:00.000Z' },
              ],
              facts: [
                {
                  path: 'incident.clientsAffectedPercent',
                  entityId: 'northwind-payments',
                  value: 11,
                  bound: 'exact',
                },
              ],
              verdict: 'met',
              tests: [{ id: 'clients', status: 'met' }],
            },
            {
              entityId: 'northwind-digital',
              status: 'excluded',
              occurrences: [],
              facts: [],
              verdict: null,
              tests: [],
            },
          ],
        },
      ],
    };
    expect(contract.output.safeParse(view).success).toBe(true);
  });
});

describe('v1.facts.record (F2 D19)', () => {
  it('records a value, a forced unknown, or a return to the derived value', () => {
    for (const entry of [
      { kind: 'value', value: 3 },
      { kind: 'value', value: true },
      { kind: 'value', value: 'confirmed' },
      { kind: 'value', value: ['media', 'complaints'] },
      { kind: 'unknown' },
      { kind: 'derived' },
    ]) {
      expect(
        record.safeParse({
          path: 'incident.downtimeHours',
          entityId: 'northwind-payments',
          entry,
          note: null,
          idempotencyKey: KEY,
        }).success,
      ).toBe(true);
    }
  });

  it('refuses a path outside the incident facts, and unknown keys', () => {
    expect(
      record.safeParse({
        path: 'entity.country',
        entityId: null,
        entry: { kind: 'unknown' },
        note: null,
        idempotencyKey: KEY,
      }).success,
    ).toBe(false);
    expect(
      record.safeParse({
        path: 'incident.downtimeHours',
        entityId: null,
        entry: { kind: 'unknown' },
        note: null,
        idempotencyKey: KEY,
        by: 'x',
      }).success,
    ).toBe(false);
  });

  it('refuses a number that is not finite or is negative', () => {
    const value = (v: number) =>
      record.safeParse({
        path: 'incident.downtimeHours',
        entityId: 'e',
        entry: { kind: 'value', value: v },
        note: null,
        idempotencyKey: KEY,
      }).success;
    expect(value(-1)).toBe(false);
    expect(value(Number.POSITIVE_INFINITY)).toBe(false);
  });
});

describe('v1.decisions.record', () => {
  it('may bind to the facts the person saw (F2 D10)', () => {
    const input = contracts['v1.decisions.record'].input;
    const base = {
      regimeId: 'eu-dora',
      outcome: 'major',
      entityIds: ['northwind-payments'],
      rationale: 'Critical function, five member states',
      idempotencyKey: KEY,
    };
    expect(input.safeParse(base).success).toBe(true);
    expect(input.safeParse({ ...base, factsHash: 'a'.repeat(64) }).success).toBe(true);
    expect(input.safeParse({ ...base, factsHash: 'nope' }).success).toBe(false);
  });
});

describe('panel modal for the Classify tab', () => {
  it('opens the fact editor with the view the person saw', async () => {
    const { panelModalContextSchema } = await import('./v1/modal');
    const { SAMPLE_BOARD } = await import('../testing/sampleBoard');
    expect(
      panelModalContextSchema.safeParse({
        v: 1,
        dialog: { kind: 'fact', path: 'incident.downtimeHours', entityId: 'northwind-payments' },
        board: SAMPLE_BOARD,
        classify: SAMPLE_CLASSIFY,
      }).success,
    ).toBe(true);
  });

  it('opens the decision dialog on the suggested outcome, bound to the facts hash', async () => {
    const { panelModalContextSchema } = await import('./v1/modal');
    const { SAMPLE_BOARD } = await import('../testing/sampleBoard');
    expect(
      panelModalContextSchema.safeParse({
        v: 1,
        dialog: {
          kind: 'decision',
          regimeId: 'eu-dora',
          outcome: 'major',
          factsHash: 'a'.repeat(64),
        },
        board: SAMPLE_BOARD,
        classify: SAMPLE_CLASSIFY,
      }).success,
    ).toBe(true);
  });

  it('returns the new view and a notice when a fact was saved', async () => {
    const { classifyModalResultSchema } = await import('./v1/modal');
    expect(
      classifyModalResultSchema.safeParse({ classify: SAMPLE_CLASSIFY, notice: 'Fact recorded.' })
        .success,
    ).toBe(true);
  });
});
