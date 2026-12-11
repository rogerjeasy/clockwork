import { describe, expect, it } from 'vitest';
import type { RecordChange } from '../evidence/changes';
import { timelineEntry, type TimelineContext } from '../evidence/timeline';
import { BUILTIN_REGIMES } from '../rules/builtin';
import {
  factProposalsOf,
  fillsItself,
  openFactProposals,
  quoteFound,
  quoteSupports,
  type FactProposal,
} from './factProposals';
import type { EnteredFact } from './facts';

const AT = '2026-11-14T02:10:00.000Z';
const NP = 'northwind-payments';

const proposal = (id: string, overrides: Partial<FactProposal> = {}): FactProposal => ({
  id,
  path: 'incident.clientsAffectedPercent',
  entityId: NP,
  value: 18,
  quote: '18% of our clients cannot take card payments',
  source: 'description',
  commentId: null,
  via: 'agent',
  by: 'acc-maya',
  at: AT,
  ...overrides,
});

const accepted = (proposalId: string): EnteredFact => ({
  path: 'incident.clientsAffectedPercent',
  entityId: NP,
  entry: { kind: 'value', value: 18 },
  note: null,
  by: 'acc-tomasz',
  at: AT,
  proposalId,
});

describe('quoteFound (ADR-49)', () => {
  const text =
    'Card authorisations are failing.\n\nUpdate:  18% of our clients\ncannot take card payments.';

  it('finds a quote that differs from the incident only by whitespace or a line break', () => {
    expect(quoteFound(text, '18% of our clients cannot take card payments')).toBe(true);
    expect(quoteFound(text, '  Update: 18% of\tour clients  ')).toBe(true);
    expect(quoteFound('a b', 'a b')).toBe(true);
  });

  it('refuses a quote that differs in any word, number or letter case', () => {
    expect(quoteFound(text, '19% of our clients cannot take card payments')).toBe(false);
    expect(quoteFound(text, '18% of all clients cannot take card payments')).toBe(false);
    expect(quoteFound(text, 'card Authorisations are failing')).toBe(false);
  });

  it('refuses a quote that is only whitespace', () => {
    expect(quoteFound(text, ' \n ')).toBe(false);
  });
});

describe('quoteSupports (ADR-49)', () => {
  it('accepts a phrase that states a number value as written', () => {
    expect(quoteSupports('18% of our clients cannot take card payments', 18)).toBe(true);
    expect(quoteSupports('estimate 3 hours before recovery', 3)).toBe(true);
    expect(quoteSupports('roughly 2.5 hours', 2.5)).toBe(true);
    expect(quoteSupports('about 2,5 hours', 2.5)).toBe(true);
    expect(quoteSupports('1,200,000 cards declined', 1_200_000)).toBe(true);
  });

  it('refuses a number value the quote does not state', () => {
    expect(quoteSupports('18% of our clients cannot pay', 40)).toBe(false);
    expect(quoteSupports('most of our clients cannot pay', 18)).toBe(false);
    expect(quoteSupports('118 clients cannot pay', 18)).toBe(false);
  });

  it('refuses a quote of fewer than two words, whatever the value', () => {
    expect(quoteSupports('18%', 18)).toBe(false);
    expect(quoteSupports('  yes ', true)).toBe(false);
  });

  it('leaves other values to the person who accepts them', () => {
    expect(quoteSupports('customer data was exposed', true)).toBe(true);
    expect(quoteSupports('payments in Ireland and Spain', ['IE', 'ES'])).toBe(true);
  });

  it('needs the quote to state words a person would write themselves, such as a root cause (ADR-54)', () => {
    expect(
      quoteSupports(
        'caused again by PRB-12 card switch  failover',
        'prb-12 Card switch failover',
        true,
      ),
    ).toBe(true);
    expect(quoteSupports('caused again by the card switch', 'PRB-12', true)).toBe(false);
  });
});

describe('fillsItself', () => {
  it('names the facts Clockwork computes or currently derives', () => {
    expect(
      fillsItself({ path: 'incident.durationHours', source: { kind: 'unknown', forced: null } }),
    ).toBe(true);
    expect(
      fillsItself({
        path: 'incident.clientsAffected',
        source: { kind: 'derived', from: 'impact' },
      }),
    ).toBe(true);
    expect(
      fillsItself({ path: 'incident.downtimeHours', source: { kind: 'unknown', forced: null } }),
    ).toBe(false);
  });
});

describe('openFactProposals', () => {
  it('keeps the latest per fact and entity, unless dismissed or accepted', () => {
    const open = openFactProposals(
      [
        proposal('a'),
        proposal('b'),
        proposal('c', { path: 'incident.downtimeHours', value: 3 }),
        proposal('d', { entityId: 'northwind-europe' }),
        proposal('e', { path: 'incident.maliciousIntent', entityId: null, value: 'none' }),
      ],
      [{ proposalId: 'c', by: 'acc-tomasz', at: AT }],
      [accepted('d'), { ...accepted('x'), proposalId: undefined }],
    );
    expect(open.map((p) => p.id)).toEqual(['b', 'e']);
  });

  it('lets a newer proposal replace the waiting one, even once the newer is dismissed', () => {
    const open = openFactProposals(
      [proposal('a'), proposal('b')],
      [{ proposalId: 'b', by: 'acc-tomasz', at: AT }],
      [],
    );
    expect(open).toEqual([]);
  });
});

describe('fact proposals on the record', () => {
  const both = [
    proposal('a'),
    proposal('b', {
      source: 'comment',
      commentId: '10021',
      entityId: null,
      value: 'confirmed',
      path: 'incident.maliciousIntent',
      quote: 'confirmed malicious',
    }),
  ];
  const proposed: RecordChange = { kind: 'fact_proposed', proposals: both };
  const dismissed: RecordChange = {
    kind: 'fact_proposal_dismissed',
    dismissal: { proposalId: 'a', by: 'acc-tomasz', at: AT },
  };

  it('reads proposals and dismissals out of the changes, oldest first', () => {
    expect(factProposalsOf([proposed, dismissed, { kind: 'demo_marked' } as RecordChange])).toEqual(
      {
        factProposals: both,
        factDismissals: [{ proposalId: 'a', by: 'acc-tomasz', at: AT }],
      },
    );
  });

  const context: TimelineContext = {
    regimes: BUILTIN_REGIMES,
    obligationTitle: (key) => key,
    entityName: (id) => (id === NP ? 'Northwind Payments' : id),
  };
  const entry = (change: RecordChange, type: string) =>
    timelineEntry(
      {
        seq: 1,
        issueKey: 'INC-412',
        type,
        payload: change,
        actor: 'acc-maya',
        at: AT,
        prevHash: 'b'.repeat(64),
        hash: 'a'.repeat(64),
        change,
      },
      context,
    );

  it('words a proposal as a proposal, with each value, quote and source', () => {
    expect(entry(proposed, 'fact.proposed')).toMatchObject({
      category: 'fact',
      title: 'Proposal by AI agent: 2 facts',
      details: [
        {
          kind: 'text',
          label: 'Share of clients of the service affected · Northwind Payments',
          text: '18 % · from the description: "18% of our clients cannot take card payments"',
        },
        {
          kind: 'text',
          label: 'The access was malicious',
          text: 'Confirmed · from comment 10021: "confirmed malicious"',
        },
        { kind: 'text', label: 'Proposal', text: 'a, b' },
      ],
    });
    expect(entry(dismissed, 'fact.proposal_dismissed')).toMatchObject({
      category: 'fact',
      title: 'Fact proposal dismissed',
      details: [{ kind: 'text', label: 'Proposal', text: 'a' }],
    });
  });

  it('names the proposal a fact was accepted from', () => {
    const fact: RecordChange = { kind: 'fact', fact: accepted('a') };
    expect(entry(fact, 'fact.recorded').details).toContainEqual({
      kind: 'text',
      label: 'Accepted proposal',
      text: 'a',
    });
  });
});
