import { BOARDS, IMPACTS } from '@clockwork/ui-shared/testing';
import { describe, expect, it } from 'vitest';
import { countryName, gapLines, noticePrefill, summaryLines, trackedContracts } from './model';

const ZONE = 'Europe/Dublin';
const LOCALE = 'en-GB';
const lines = (view: (typeof IMPACTS)[keyof typeof IMPACTS]) =>
  summaryLines(view, { zone: ZONE, locale: LOCALE }).map((line) => [line.text, line.source]);

describe('summaryLines (DESIGN.md S4)', () => {
  it('tells the demo story, each sentence with its source', () => {
    expect(lines(IMPACTS.demo)).toEqual([
      [
        '2 affected services, all critical',
        'recorded by Tomasz Nowak, 2026-11-14 01:20 GMT (01:20 UTC)',
      ],
      [
        '12 customer organisations in 6 countries, 5 of them EU member states',
        'Clockwork catalogue · Organizations field',
      ],
      [
        'Data in scope: personal data, cardholder data, authentication credentials',
        'Clockwork catalogue',
      ],
      [
        '3 contracts may require a customer notice; if triggered, the first is due 2026-11-15 01:12 GMT (01:12 UTC)',
        'Clockwork catalogue',
      ],
      [
        'Regulators in scope: CBI (DORA), DPC (GDPR), ICO (UK GDPR), NCSC-IE (NIS2), SEC',
        'entity profile',
      ],
      ['Upcoming: FCA/PRA from 2027-03-18', 'entity profile'],
    ]);
  });

  it('names a regime awaiting its final rule without a date (ADR-41)', () => {
    const { impact } = IMPACTS.demo;
    if (impact === null) throw new Error('the demo impact is resolved');
    const view = {
      ...IMPACTS.demo,
      impact: {
        ...impact,
        upcoming: [
          ...impact.upcoming,
          {
            regimeId: 'us-circia',
            regimeShortName: 'CIRCIA',
            effectiveFrom: '2022-03-15',
            entityIds: ['northwind-holdings'],
            reason: 'not_in_force' as const,
            pending: true,
          },
        ],
      },
    };
    expect(lines(view).at(-1)).toEqual([
      'Upcoming: FCA/PRA from 2027-03-18, CIRCIA, awaiting its final rule',
      'entity profile',
    ]);
  });

  it('says plainly when nothing is recorded yet', () => {
    expect(lines(IMPACTS.nothingRecorded).slice(0, 3)).toEqual([
      ['0 affected services', 'not recorded yet'],
      ['No customer organisations reached', 'Clockwork catalogue · Organizations field'],
      ['No data categories recorded for these services', 'Clockwork catalogue'],
    ]);
  });

  it('has no summary without an entity profile', () => {
    expect(lines(IMPACTS.noProfile)).toEqual([]);
  });
});

describe('gapLines', () => {
  it('names the customers each gap is about', () => {
    expect(gapLines(IMPACTS.gaps)).toEqual([
      'No country is recorded for Highland Cycles Ltd, so the regimes that depend on where customers are cannot use it.',
      'Initech Ireland Ltd is named on the incident but not in Clockwork’s catalogue: its country and contracts are unknown.',
    ]);
  });

  it('agrees the verb with how many organisations it names', () => {
    const impact = IMPACTS.gaps.impact;
    if (!impact) throw new Error('the gaps fixture has an impact');
    const two = {
      ...IMPACTS.gaps,
      impact: {
        ...impact,
        gaps: [
          { kind: 'organization_not_in_catalogue' as const, customerKeys: ['org:99', 'highland'] },
        ],
      },
    };
    expect(gapLines(two)).toEqual([
      'Initech Ireland Ltd and Highland Cycles Ltd are named on the incident but not in Clockwork’s catalogue: their country and contracts are unknown.',
    ]);
  });

  it('reports an unreadable Organizations field', () => {
    expect(gapLines(IMPACTS.organizationsUnavailable)).toEqual([
      'Clockwork could not read the incident’s Organizations field. Customers named there are missing; customers reached through services are shown.',
    ]);
  });
});

describe('trackedContracts', () => {
  it('finds the contract clauses already tracked on the board, with their state', () => {
    expect([...trackedContracts(BOARDS.decided)]).toEqual([['acme-msa', 'running']]);
    expect(trackedContracts(BOARDS.fresh).size).toBe(0);
  });
});

describe('noticePrefill (design D8)', () => {
  it('fills the obligation from the clause: label, customer and due time', () => {
    const acme = IMPACTS.demo.impact?.customers.find((customer) => customer.key === 'acme');
    const contract = acme?.contracts[0];
    if (!acme || !contract) throw new Error('the demo has Acme’s MSA');
    expect(noticePrefill(acme, contract)).toEqual({
      label: 'Customer notice · MSA §12.3',
      counterpart: 'Acme Ltd',
      dueAt: '2026-11-15T01:12:00.000Z',
      contractId: 'acme-msa',
    });
  });
});

describe('countryName', () => {
  it('names a country in the reader’s language', () => {
    expect(countryName('DE', 'en-GB')).toBe('Germany');
    expect(countryName('GB', 'en-GB')).toBe('United Kingdom');
  });
});
