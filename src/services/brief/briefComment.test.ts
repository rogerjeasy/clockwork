import { DISCLAIMER } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import type { IncidentBrief } from '../../domain/brief/brief';
import { segmentText } from '../../testing/comments';
import { briefComment } from './briefComment';

const BRIEF: IncidentBrief = {
  issueKey: 'INC-12',
  drill: false,
  asOf: '2026-12-08 05:12 CET (04:12 UTC)',
  open: 2,
  firstDue: '2026-12-08 08:12 CET (07:12 UTC)',
  obligations: [
    {
      regime: 'DORA',
      notice: 'Initial notification',
      counterpart: 'Central Bank of Ireland',
      entity: 'Northwind Payments Ltd',
      due: '2026-12-08 08:12 GMT (08:12 UTC)',
      state: 'due_soon',
      ownerRole: 'compliance',
      ownerName: 'Tomasz Nowak',
    },
    {
      regime: 'Contract',
      notice: 'Customer notice',
      counterpart: 'Acme Bank',
      entity: null,
      due: null,
      state: 'not_started',
      ownerRole: 'account',
      ownerName: null,
    },
  ],
  decisions: [
    {
      regime: 'NIS2',
      entities: ['Northwind Payments Ltd', 'Northwind EU'],
      deciders: ['compliance', 'legal'],
    },
    { regime: 'SEC', entities: [], deciders: ['compliance'] },
  ],
  earlierSign: {
    kind: 'alert.created',
    at: '2026-12-08 03:40 CET (02:40 UTC)',
    awarenessAt: '2026-12-08 04:00 CET (03:00 UTC)',
  },
  next: {
    action: 'Draft and save the DORA · Initial notification',
    owner: 'Compliance Owner (Tomasz Nowak)',
    where: 'Jira › INC-12 › Clockwork panel › Drafts tab',
  },
};

const lines = (brief: IncidentBrief) =>
  briefComment(brief).map((paragraph) => paragraph.map(segmentText).join(''));

describe('briefComment', () => {
  it('writes the headline, one line per obligation, the decisions, the earlier sign, the next step and the disclaimer', () => {
    expect(lines(BRIEF)).toEqual([
      'Clockwork regulatory brief, as of 2026-12-08 05:12 CET (04:12 UTC)',
      'INC-12 owes 2 regulatory notifications; first due 2026-12-08 08:12 CET (07:12 UTC).',
      'DORA · Initial notification · Central Bank of Ireland · Northwind Payments Ltd · due 2026-12-08 08:12 GMT (08:12 UTC) · Due soon · Owner: Compliance Owner (Tomasz Nowak)',
      'Contract · Customer notice · Acme Bank · no due time yet · Not started · Owner: Account Owner',
      'Decision needed: NIS2 for Northwind Payments Ltd, Northwind EU. Decided by the Compliance Owner or Legal Approver.',
      'Decision needed: SEC. Decided by the Compliance Owner.',
      'Earlier sign: Alert opened at 2026-12-08 03:40 CET (02:40 UTC), before the awareness the clocks count from, 2026-12-08 04:00 CET (03:00 UTC). A person reviews it in the Clocks tab.',
      'Next: Draft and save the DORA · Initial notification — Compliance Owner (Tomasz Nowak) (Jira › INC-12 › Clockwork panel › Drafts tab)',
      'A person takes every legal action: this brief changed no clock, decision or notice. The Clockwork panel on this incident has the full board.',
      DISCLAIMER,
    ]);
  });

  it('says so when nothing is owed, or nothing has a due time yet', () => {
    const none = { ...BRIEF, open: 0, firstDue: null, obligations: [], decisions: [] };
    expect(lines({ ...none, earlierSign: null, next: { ...BRIEF.next, where: null } })).toEqual([
      'Clockwork regulatory brief, as of 2026-12-08 05:12 CET (04:12 UTC)',
      'INC-12 owes no open regulatory notification now.',
      'Next: Draft and save the DORA · Initial notification — Compliance Owner (Tomasz Nowak)',
      'A person takes every legal action: this brief changed no clock, decision or notice. The Clockwork panel on this incident has the full board.',
      DISCLAIMER,
    ]);
    expect(lines({ ...BRIEF, open: 1, firstDue: null })[1]).toBe(
      'INC-12 owes 1 regulatory notification; none has a due time yet.',
    );
  });

  it('marks every line of a drill DRILL, after saying it is an exercise', () => {
    const drill = lines({ ...BRIEF, drill: true });
    expect(drill[0]).toMatch(/^DRILL: this incident is a Clockwork tabletop exercise/);
    for (const line of drill.slice(1)) expect(line).toMatch(/^DRILL · /);
  });
});
