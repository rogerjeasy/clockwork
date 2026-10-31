import { describe, expect, it } from 'vitest';
import type { RecordChange } from '../evidence/changes';
import {
  approvalOptions,
  approvalRefusal,
  approvalsFor,
  approvalsOf,
  missingApprovals,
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
