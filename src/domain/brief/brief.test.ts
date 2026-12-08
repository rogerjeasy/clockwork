import type { Board, BoardObligation } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import { SAMPLE_BOARD } from '../../../packages/shared/src/testing/sampleBoard';
import { briefContent, incidentBrief, lastBriefOf, type BriefAwareness } from './brief';

const NEXT = {
  action: 'Confirm or reject the DORA classification',
  owner: 'Compliance Owner',
  where: null,
};
const [DORA] = SAMPLE_BOARD.obligations as [BoardObligation];

const obligation = (overrides: Partial<BoardObligation>): BoardObligation => ({
  ...DORA,
  ...overrides,
});

const board = (overrides: Partial<Board>): Board => ({ ...SAMPLE_BOARD, ...overrides });

const brief = (b: Board, awareness?: BriefAwareness | null) =>
  incidentBrief({ board: b, next: NEXT, awareness, zone: 'Europe/Dublin' });

describe('incidentBrief', () => {
  it('lists each open obligation with its regime, notice, counterpart, entity, due time, state and owner', () => {
    const got = brief(SAMPLE_BOARD);
    expect(got).toEqual({
      issueKey: 'INC-412',
      drill: false,
      asOf: '2026-11-14 02:00 GMT (02:00 UTC)',
      open: 1,
      firstDue: '2026-11-15 01:12 GMT (01:12 UTC)',
      obligations: [
        {
          regime: 'DORA',
          notice: 'Initial notification',
          counterpart: 'Central Bank of Ireland',
          entity: 'Northwind Payments Ltd',
          due: '2026-11-15 01:12 GMT (01:12 UTC)',
          state: 'needs_decision',
          ownerRole: 'compliance',
          ownerName: null,
        },
      ],
      decisions: [
        { regime: 'DORA', entities: ['Northwind Payments Ltd'], deciders: ['compliance', 'legal'] },
      ],
      earlierSign: null,
      next: NEXT,
    });
  });

  it('leaves out filed obligations, orders the rest by urgency and names the first deadline', () => {
    const got = brief(
      board({
        obligations: [
          obligation({ key: 'a', state: 'running', dueAt: '2026-11-16T09:00:00.000Z' }),
          obligation({ key: 'b', state: 'submitted', dueAt: '2026-11-14T09:00:00.000Z' }),
          obligation({ key: 'c', state: 'overdue', dueAt: '2026-11-15T09:00:00.000Z' }),
          obligation({ key: 'd', state: 'running', dueAt: '2026-11-15T03:00:00.000Z' }),
          obligation({ key: 'e', state: 'not_started', dueAt: null }),
        ],
      }),
    );
    expect(got.open).toBe(4);
    expect(got.obligations.map((o) => [o.state, o.due])).toEqual([
      ['overdue', '2026-11-15 09:00 GMT (09:00 UTC)'],
      ['running', '2026-11-15 03:00 GMT (03:00 UTC)'],
      ['running', '2026-11-16 09:00 GMT (09:00 UTC)'],
      ['not_started', null],
    ]);
    expect(got.firstDue).toBe('2026-11-15 03:00 GMT (03:00 UTC)');
  });

  it('writes a due time in the regulator’s zone, else the entity’s, and names a regulator not set up by its key', () => {
    const got = brief(
      board({
        obligations: [
          obligation({
            counterpart: {
              kind: 'regulator',
              name: 'BaFin',
              shortName: 'BaFin',
              zone: 'Europe/Berlin',
            },
          }),
          obligation({ key: 'x', counterpart: { kind: 'missing_regulator', regulator: 'cssf' } }),
        ],
      }),
    );
    expect(got.obligations.map((o) => [o.counterpart, o.due])).toEqual([
      ['BaFin', '2026-11-15 02:12 CET (01:12 UTC)'],
      ['cssf', '2026-11-15 01:12 GMT (01:12 UTC)'],
    ]);
  });

  it('names the owner, and an entity the profile no longer has by its id, and none for a hand-added one', () => {
    const got = brief(
      board({
        obligations: [
          obligation({ ownerRole: 'legal', ownerAccount: 'acc-tomasz' }),
          obligation({ key: 'y', ownerRole: null, ownerAccount: 'acc-gone', entityId: 'gone' }),
          obligation({ key: 'z', entityId: null }),
        ],
      }),
    );
    expect(got.obligations.map((o) => [o.ownerRole, o.ownerName, o.entity])).toEqual([
      ['legal', 'Tomasz Nowak', 'Northwind Payments Ltd'],
      ['compliance', null, 'gone'],
      ['compliance', null, null],
    ]);
  });

  it('says nothing is owed when every obligation is closed', () => {
    const got = brief(
      board({ obligations: [obligation({ state: 'submitted' })], decisionsNeeded: [] }),
    );
    expect(got).toMatchObject({ open: 0, firstDue: null, obligations: [], decisions: [] });
  });

  it('marks a drill, whose times run on its virtual clock', () => {
    const drill = {
      id: 'd1',
      scenarioTitle: 'Ransomware',
      startedAt: '2026-11-14T01:00:00.000Z',
      compression: 60,
      stopsAt: '2026-11-14T03:00:00.000Z',
      ended: false,
    };
    expect(brief(board({ drill })).drill).toBe(true);
  });

  describe('the earliest sign of awareness', () => {
    const AWARE = '2026-11-14T01:12:00.000Z';
    const sign = (verdict: BriefAwareness['verdict'], at: string): BriefAwareness => ({
      verdict,
      awarenessAt: AWARE,
      earliest: { kind: 'alert.created', at },
    });

    it('is named when it is earlier than the awareness the clocks count from', () => {
      expect(
        brief(SAMPLE_BOARD, sign('earlier_sign', '2026-11-13T22:40:00.000Z')).earlierSign,
      ).toEqual({
        kind: 'alert.created',
        at: '2026-11-13 22:40 GMT (22:40 UTC)',
        awarenessAt: '2026-11-14 01:12 GMT (01:12 UTC)',
      });
    });

    it('is left out when the review found none, a person reviewed it, or it is not earlier', () => {
      expect(
        brief(SAMPLE_BOARD, sign('consistent', '2026-11-13T22:40:00.000Z')).earlierSign,
      ).toBeNull();
      expect(
        brief(SAMPLE_BOARD, sign('reviewed', '2026-11-13T22:40:00.000Z')).earlierSign,
      ).toBeNull();
      expect(brief(SAMPLE_BOARD, sign('earlier_sign', AWARE)).earlierSign).toBeNull();
      expect(
        brief(SAMPLE_BOARD, { verdict: 'earlier_sign', awarenessAt: AWARE, earliest: null })
          .earlierSign,
      ).toBeNull();
      expect(brief(SAMPLE_BOARD, null).earlierSign).toBeNull();
    });
  });
});

describe('lastBriefOf', () => {
  const posted = (id: string) => ({
    kind: 'brief_posted' as const,
    brief: {
      id,
      contentHash: id.repeat(64),
      commentId: null,
      source: 'agent' as const,
      by: 'acc-t',
      at: '2026-11-14T02:00:00.000Z',
    },
  });

  it('is the latest brief recorded, whatever came between', () => {
    const between = { kind: 'approval_request_unposted' as const, requestId: 'r', at: 'x' };
    expect(lastBriefOf([posted('a'), between, posted('b'), between])?.id).toBe('b');
  });

  it('is null before any brief', () => {
    expect(lastBriefOf([])).toBeNull();
  });
});

describe('briefContent', () => {
  it('is the same for the same brief at another time, and differs when anything else does', () => {
    const now = brief(SAMPLE_BOARD);
    const later = brief(board({ generatedAt: '2026-11-14T03:00:00.000Z' }));
    const overdue = brief(board({ obligations: [obligation({ state: 'overdue' })] }));
    expect(later.asOf).not.toBe(now.asOf);
    expect(briefContent(later)).toBe(briefContent(now));
    expect(briefContent(overdue)).not.toBe(briefContent(now));
  });
});
