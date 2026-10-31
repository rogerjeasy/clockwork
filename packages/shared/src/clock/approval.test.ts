import { describe, expect, it } from 'vitest';
import { approvalNeeds } from './approval';

const at = '2026-11-14T02:30:00.000Z';

describe('approvalNeeds (F6.2 R8)', () => {
  it('has nothing to say when the rule asks for no approval, or the board predates approvals', () => {
    expect(approvalNeeds({ approvals: [], approval: { version: 1, approved: [] } })).toBeNull();
    expect(approvalNeeds({ approvals: ['legal'] })).toBeNull();
  });

  it('needs every role before a version is saved', () => {
    expect(
      approvalNeeds({
        approvals: ['legal', 'compliance'],
        approval: { version: null, approved: [] },
      }),
    ).toEqual({ version: null, missing: ['legal', 'compliance'] });
  });

  it('names the roles still missing on the latest version, none once approved', () => {
    const approval = { version: 3, approved: [{ role: 'legal' as const, by: 'acc-priya', at }] };
    expect(approvalNeeds({ approvals: ['legal', 'compliance'], approval })).toEqual({
      version: 3,
      missing: ['compliance'],
    });
    expect(approvalNeeds({ approvals: ['legal'], approval })).toEqual({ version: 3, missing: [] });
  });
});
