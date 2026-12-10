import { describe, expect, it } from 'vitest';
import type { RecordChange } from '../evidence/changes';
import {
  approvalOptions,
  approvalProgress,
  approvalRefusal,
  approvalsFor,
  approvalsOf,
  missingApprovals,
  requestsOf,
  waivableRoles,
  withdrawalsOf,
  type DraftApproval,
} from './approvals';
import type { DraftVersion } from './draft';

const KEY = 'northwind-payments:eu-dora:final';

const version = (n: number, savedBy = 'acc-tomasz'): DraftVersion => ({
  id: `d${String(n)}`,
  obligationKey: KEY,
  version: n,
  template: { id: 'eu-dora', version: '2026.10', report: 'final' },
  fields: { '2.4': { value: `Description v${String(n)}`, origin: 'person', sources: [] } },
  contentHash: String(n).repeat(64),
  savedBy,
  savedAt: '2026-11-14T02:00:00.000Z',
});

const approval = (
  n: number,
  role: DraftApproval['role'],
  by: string,
  obligationKey = KEY,
): DraftApproval => ({
  id: `a-${String(n)}-${role}`,
  obligationKey,
  version: n,
  contentHash: String(n).repeat(64),
  role,
  by,
  at: '2026-11-14T02:30:00.000Z',
  comment: null,
});

describe('approvalsOf (F6 A10)', () => {
  it('reads every approval, oldest first, and ignores other changes', () => {
    const changes: RecordChange[] = [
      { kind: 'draft', draft: version(1) },
      { kind: 'draft_approved', approval: approval(1, 'legal', 'acc-priya') },
      { kind: 'draft_approved', approval: approval(1, 'compliance', 'acc-ana') },
    ];
    expect(approvalsOf(changes).map((a) => a.role)).toEqual(['legal', 'compliance']);
  });
});

describe('withdrawals (F6.2 R1)', () => {
  const withdrawn = (of: DraftApproval): RecordChange => ({
    kind: 'draft_approval_withdrawn',
    withdrawal: {
      id: `w-${of.id}`,
      approvalId: of.id,
      obligationKey: of.obligationKey,
      version: of.version,
      role: of.role,
      by: of.by,
      at: '2026-11-14T02:40:00.000Z',
      reason: 'Spotted a wrong member state.',
    },
  });

  it('stops counting a withdrawn approval, and keeps the withdrawal', () => {
    const legal = approval(1, 'legal', 'acc-priya');
    const changes: RecordChange[] = [
      { kind: 'draft_approved', approval: legal },
      { kind: 'draft_approved', approval: approval(1, 'compliance', 'acc-ana') },
      withdrawn(legal),
    ];
    expect(approvalsOf(changes).map((a) => a.role)).toEqual(['compliance']);
    expect(withdrawalsOf(changes)).toEqual([
      expect.objectContaining({ approvalId: legal.id, reason: 'Spotted a wrong member state.' }),
    ]);
  });

  it('counts an approval given again after a withdrawal', () => {
    const first = approval(1, 'legal', 'acc-priya');
    const again = { ...approval(1, 'legal', 'acc-priya'), id: 'a-again' };
    const changes: RecordChange[] = [
      { kind: 'draft_approved', approval: first },
      withdrawn(first),
      { kind: 'draft_approved', approval: again },
    ];
    expect(approvalsOf(changes)).toEqual([again]);
  });
});

describe('requestsOf (F6.2 R4)', () => {
  it('reads every approval request, oldest first', () => {
    const request = {
      id: 'r1',
      obligationKey: KEY,
      version: 2,
      roles: ['legal' as const],
      mentioned: ['acc-priya'],
      by: 'acc-tomasz',
      at: '2026-11-14T02:20:00.000Z',
    };
    expect(requestsOf([{ kind: 'approval_requested', request }])).toEqual([
      { ...request, notified: true },
    ]);
  });

  it('marks a request whose comment Jira did not post, so nobody counts it as asked', () => {
    const request = {
      id: 'r1',
      obligationKey: KEY,
      version: 2,
      roles: ['legal' as const],
      mentioned: ['acc-priya'],
      by: 'acc-tomasz',
      at: '2026-11-14T02:20:00.000Z',
    };
    expect(
      requestsOf([
        { kind: 'approval_requested', request },
        { kind: 'approval_request_unposted', requestId: 'r1', at: '2026-11-14T02:20:05.000Z' },
      ]),
    ).toEqual([{ ...request, notified: false }]);
  });
});

describe('approvalProgress (F6.2 R8)', () => {
  const obligation = { key: KEY, approvals: ['legal', 'compliance'] as const };

  it('waits for a first version, needing every role', () => {
    expect(approvalProgress(obligation, [], [])).toEqual({
      version: null,
      approved: [],
      missing: ['legal', 'compliance'],
    });
  });

  it('reads the latest version’s approvals and the roles still missing', () => {
    const legal = approval(2, 'legal', 'acc-priya');
    const progress = approvalProgress(
      obligation,
      [version(1), version(2)],
      [approval(1, 'compliance', 'acc-ana'), legal],
    );
    expect(progress).toEqual({ version: 2, approved: [legal], missing: ['compliance'] });
  });
});

describe('approvalsFor (F6 A1)', () => {
  it('keeps only the approvals of that version of that notice', () => {
    const all = [
      approval(1, 'legal', 'acc-priya'),
      approval(2, 'legal', 'acc-priya'),
      approval(2, 'legal', 'acc-priya', 'other'),
    ];
    expect(approvalsFor(all, KEY, 2)).toEqual([all[1]]);
  });
});

describe('missingApprovals (F6 A5)', () => {
  const all = [approval(2, 'legal', 'acc-priya')];

  it('lists the required roles not approved on the version named', () => {
    expect(missingApprovals(['legal', 'compliance'], all, KEY, 2)).toEqual(['compliance']);
    expect(missingApprovals(['legal'], all, KEY, 2)).toEqual([]);
  });

  it('does not count an approval of another version', () => {
    expect(missingApprovals(['legal'], all, KEY, 3)).toEqual(['legal']);
  });

  it('lists every required role when no version is named', () => {
    expect(missingApprovals(['legal', 'compliance'], all, KEY, null)).toEqual([
      'legal',
      'compliance',
    ]);
  });
});

describe('approvalRefusal (F6 A2, A3)', () => {
  const base = {
    required: ['legal', 'compliance'] as const,
    held: ['legal', 'compliance'] as const,
    approvals: [] as DraftApproval[],
    version: version(2),
    versions: [version(2)],
    approver: 'acc-priya',
  };

  it('allows a holder of a required role who did not save the version', () => {
    expect(approvalRefusal({ ...base, role: 'legal' })).toBeNull();
  });

  it('refuses a role the notice does not require', () => {
    expect(approvalRefusal({ ...base, role: 'dpo' })).toBe('not_required');
  });

  it('refuses a role already approved on this version', () => {
    const approvals = [approval(2, 'legal', 'acc-daniel')];
    expect(approvalRefusal({ ...base, approvals, role: 'legal' })).toBe('role_done');
  });

  it('refuses a role the person does not hold', () => {
    expect(approvalRefusal({ ...base, held: ['compliance'], role: 'legal' })).toBe('no_role');
  });

  it('refuses whoever saved the version: four-eyes', () => {
    expect(approvalRefusal({ ...base, approver: 'acc-tomasz', role: 'legal' })).toBe('four_eyes');
  });

  it('refuses an author of an earlier version too, so a later save by someone else changes nothing', () => {
    // Tomasz wrote version 1; Priya only masked a detail in version 2.
    const versions = [version(1, 'acc-tomasz'), version(2, 'acc-priya')];
    const attempt = { ...base, versions, version: version(2, 'acc-priya') };
    expect(approvalRefusal({ ...attempt, approver: 'acc-tomasz', role: 'legal' })).toBe(
      'four_eyes',
    );
    expect(approvalRefusal({ ...attempt, approver: 'acc-priya', role: 'legal' })).toBe('four_eyes');
    expect(approvalRefusal({ ...attempt, approver: 'acc-ana', role: 'legal' })).toBeNull();
  });

  it('counts as authors only those who saved since the last version with every approval', () => {
    const versions = [version(1, 'acc-tomasz'), version(2, 'acc-ana')];
    const approvals = [approval(1, 'legal', 'acc-priya'), approval(1, 'compliance', 'acc-dan')];
    const attempt = { ...base, versions, approvals, version: version(2, 'acc-ana') };
    expect(approvalRefusal({ ...attempt, approver: 'acc-tomasz', role: 'legal' })).toBeNull();
    expect(approvalRefusal({ ...attempt, approver: 'acc-ana', role: 'legal' })).toBe('four_eyes');
  });

  it('refuses a second role to someone who already approved this version', () => {
    const approvals = [approval(2, 'legal', 'acc-priya')];
    expect(approvalRefusal({ ...base, approvals, role: 'compliance' })).toBe('already_approved');
  });

  it('counts approvals of other versions for nothing', () => {
    const approvals = [approval(1, 'legal', 'acc-priya')];
    expect(approvalRefusal({ ...base, approvals, role: 'legal' })).toBeNull();
  });
});

describe('approvalOptions (F6 A8)', () => {
  const base = {
    required: ['legal', 'compliance'] as const,
    held: ['legal', 'compliance'] as const,
    approvals: [] as DraftApproval[],
    version: version(2),
    versions: [version(2)],
    approver: 'acc-priya',
  };

  it('offers every open role the person may approve as', () => {
    expect(approvalOptions(base)).toEqual({ canApproveAs: ['legal', 'compliance'], blocked: null });
  });

  it('says when every required role has approved', () => {
    const approvals = [approval(2, 'legal', 'acc-a'), approval(2, 'compliance', 'acc-b')];
    expect(approvalOptions({ ...base, approvals })).toEqual({ canApproveAs: [], blocked: 'done' });
  });

  it('says nothing is required when the notice needs no approval', () => {
    expect(approvalOptions({ ...base, required: [] })).toEqual({
      canApproveAs: [],
      blocked: 'not_required',
    });
  });

  it('names four-eyes before any other reason', () => {
    expect(approvalOptions({ ...base, held: ['legal'], approver: 'acc-tomasz' })).toEqual({
      canApproveAs: [],
      blocked: 'four_eyes',
    });
  });

  it('names an approval already given before a role not held', () => {
    const approvals = [approval(2, 'legal', 'acc-priya')];
    const required = ['legal', 'compliance', 'dpo'] as const;
    expect(approvalOptions({ ...base, required, approvals })).toEqual({
      canApproveAs: [],
      blocked: 'already_approved',
    });
  });

  it('says the person holds none of the open roles', () => {
    expect(approvalOptions({ ...base, held: ['dpo'] })).toEqual({
      canApproveAs: [],
      blocked: 'no_role',
    });
  });
});

describe('four-eyes waived on demo data (ADR-52)', () => {
  const base = {
    required: ['legal', 'compliance'] as const,
    held: ['legal', 'compliance'] as const,
    approvals: [] as DraftApproval[],
    version: version(2),
    versions: [version(2)],
    approver: 'acc-tomasz',
  };

  it('lets the author approve their own text when four-eyes is waived', () => {
    expect(approvalRefusal({ ...base, role: 'legal', waiveFourEyes: true })).toBeNull();
  });

  it('lets one person approve a second role when four-eyes is waived', () => {
    const approvals = [approval(2, 'legal', 'acc-tomasz')];
    expect(
      approvalRefusal({ ...base, approvals, role: 'compliance', waiveFourEyes: true }),
    ).toBeNull();
  });

  it('still refuses a role not held, not required or already approved', () => {
    const waived = { ...base, waiveFourEyes: true };
    expect(approvalRefusal({ ...waived, held: ['compliance'], role: 'legal' })).toBe('no_role');
    expect(approvalRefusal({ ...waived, role: 'dpo' })).toBe('not_required');
    const approvals = [approval(2, 'legal', 'acc-daniel')];
    expect(approvalRefusal({ ...waived, approvals, role: 'legal' })).toBe('role_done');
  });

  it('names the open roles that only four-eyes keeps the person from approving', () => {
    expect(waivableRoles(base)).toEqual(['legal', 'compliance']);
    const approvals = [approval(2, 'legal', 'acc-tomasz')];
    expect(waivableRoles({ ...base, approvals })).toEqual(['compliance']);
  });

  it('names none for a person who may approve anyway, or who holds no open role', () => {
    expect(waivableRoles({ ...base, approver: 'acc-priya' })).toEqual([]);
    expect(waivableRoles({ ...base, held: ['dpo'] })).toEqual([]);
  });
});
