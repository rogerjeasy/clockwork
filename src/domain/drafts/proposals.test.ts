import { describe, expect, it } from 'vitest';
import { BUILTIN_REGIMES } from '../rules/builtin';
import { timelineEntry, type TimelineContext } from '../evidence/timeline';
import type { RecordChange } from '../evidence/changes';
import type { DraftVersion } from './draft';
import {
  isProposable,
  openProposals,
  proposalsOf,
  timeClaims,
  type TextProposal,
} from './proposals';

const DORA = 'np:eu-dora:initial';
const AT = '2026-11-14T04:40:00.000Z';
const proposal = (id: string, fieldId = '3.34', obligationKey = DORA): TextProposal => ({
  id,
  obligationKey,
  fieldId,
  text: `words ${id}`,
  basis: null,
  via: 'agent',
  by: 'acc-t',
  at: AT,
});

describe('isProposable (F5.3)', () => {
  it('admits only free text a person writes whole', () => {
    expect(isProposable({ type: 'long_text', fill: { kind: 'person', look_at: [] } })).toBe(true);
    expect(
      isProposable({
        type: 'long_text',
        fill: { kind: 'person', prefill: 'incident.summary', look_at: [] },
      }),
    ).toBe(false);
    expect(isProposable({ type: 'text', fill: { kind: 'person', look_at: [] } })).toBe(false);
    expect(isProposable({ type: 'datetime', fill: { kind: 'person', look_at: [] } })).toBe(false);
  });
});

describe('openProposals', () => {
  it('keeps the latest per field, without the dismissed or the accepted', () => {
    const accepted = { accepted: ['c'] } as unknown as DraftVersion;
    const open = openProposals(
      [
        proposal('a'),
        proposal('b'),
        proposal('c', '2.4'),
        proposal('d', '4.6'),
        proposal('e', '3.34', 'other'),
      ],
      [{ proposalId: 'd', by: 'acc-t', at: AT }],
      [accepted, {} as DraftVersion],
    );
    expect(open.map((p) => p.id)).toEqual(['b', 'e']);
  });
});

describe('timeClaims', () => {
  it('reads each zoned time and says whether it is before awareness', () => {
    expect(
      timeClaims('fired 00:10 UTC, fixed 04:00 UTC, later 05:00', AT, '2026-11-14T01:12:00.000Z'),
    ).toEqual([
      expect.objectContaining({ at: '2026-11-14T00:10:00.000Z', beforeAwareness: true }),
      expect.objectContaining({ at: '2026-11-14T04:00:00.000Z', beforeAwareness: false }),
    ]);
  });
});

describe('proposals on the record', () => {
  const proposed: RecordChange = { kind: 'draft_proposed', proposal: proposal('a') };
  const dismissed: RecordChange = {
    kind: 'draft_proposal_dismissed',
    dismissal: { proposalId: 'a', by: 'acc-t', at: AT },
  };

  it('reads proposals and dismissals out of the changes', () => {
    expect(proposalsOf([proposed, dismissed, { kind: 'demo_marked' } as RecordChange])).toEqual({
      proposals: [proposal('a')],
      dismissals: [{ proposalId: 'a', by: 'acc-t', at: AT }],
    });
  });

  const context: TimelineContext = {
    regimes: BUILTIN_REGIMES,
    obligationTitle: () => 'DORA · Initial notification',
    entityName: (id) => id,
  };
  const entry = (change: RecordChange, type: string) =>
    timelineEntry(
      {
        seq: 1,
        issueKey: 'INC-412',
        type,
        payload: change,
        actor: 'acc-t',
        at: AT,
        prevHash: 'b'.repeat(64),
        hash: 'a'.repeat(64),
        change,
      },
      context,
    );

  it('says a proposal is a proposal, with its words and basis', () => {
    expect(entry(proposed, 'draft.proposed')).toMatchObject({
      category: 'draft',
      title: 'Proposal by AI agent: DORA · Initial notification, field 3.34',
      details: [
        { kind: 'text', label: 'Proposed text', text: 'words a' },
        { kind: 'text', label: 'Proposal', text: 'a' },
      ],
    });
    const based: RecordChange = {
      kind: 'draft_proposed',
      proposal: { ...proposal('b'), basis: 'Comments' },
    };
    expect(entry(based, 'draft.proposed').details).toContainEqual(
      expect.objectContaining({ label: 'Written from', text: 'Comments' }),
    );
    const saved: RecordChange = {
      kind: 'draft',
      draft: {
        id: 'v',
        obligationKey: DORA,
        version: 2,
        template: { id: 'eu-dora', version: '2025.03', report: 'initial' },
        fields: {},
        contentHash: 'c'.repeat(64),
        savedBy: 'acc-t',
        savedAt: AT,
        accepted: ['p1', 'p2'],
      },
    };
    expect(entry(saved, 'draft.saved').details).toContainEqual(
      expect.objectContaining({ label: 'Proposals taken in', text: 'p1, p2' }),
    );
    expect(entry(dismissed, 'draft.proposal_dismissed')).toMatchObject({
      title: 'Proposal dismissed',
      details: [{ kind: 'text', label: 'Proposal', text: 'a' }],
    });
  });
});
