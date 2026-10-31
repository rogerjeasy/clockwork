import { describe, expect, it } from 'vitest';
import { SAMPLE_DRAFTS } from '../testing/sampleDrafts';
import { contracts } from './registry';

const KEY = '0f8fad5b-d9cb-469f-a165-70867728950e';
const save = contracts['v1.drafts.save'].input;

describe('v1.drafts.get', () => {
  it('takes the obligation to open, or none for the list only', () => {
    expect(contracts['v1.drafts.get'].input.safeParse({ obligationKey: null }).success).toBe(true);
    expect(contracts['v1.drafts.get'].input.safeParse({ obligationKey: 'a:b:c' }).success).toBe(
      true,
    );
    expect(
      contracts['v1.drafts.get'].input.safeParse({ issueKey: 'INC-1', obligationKey: null })
        .success,
    ).toBe(false);
  });

  it('answers with the drafts view', () => {
    expect(contracts['v1.drafts.get'].output.safeParse(SAMPLE_DRAFTS).success).toBe(true);
  });
});

describe('v1.drafts.save', () => {
  const valid = {
    obligationKey: 'a:b:c',
    basedOn: null,
    edits: { '2.4': 'Card payments failing' },
    refill: false,
    idempotencyKey: KEY,
  };

  it('takes the version it was based on, the edits, whether to refill, and an idempotency key', () => {
    expect(save.safeParse(valid).success).toBe(true);
    expect(
      save.safeParse({
        ...valid,
        basedOn: 3,
        edits: { '2.6': ['IE'], '2.9': true, '4.13': 2.5, '2.4': null },
      }).success,
    ).toBe(true);
  });

  it('refuses more than 100 edits, a text over 10,000 characters, and unknown keys', () => {
    const many = Object.fromEntries(Array.from({ length: 101 }, (_, i) => [`f${String(i)}`, 'x']));
    expect(save.safeParse({ ...valid, edits: many }).success).toBe(false);
    expect(save.safeParse({ ...valid, edits: { '2.4': 'x'.repeat(10_001) } }).success).toBe(false);
    expect(save.safeParse({ ...valid, by: 'x' }).success).toBe(false);
  });
});

describe('v1.drafts.compare', () => {
  it('takes two versions of one obligation’s notice', () => {
    expect(
      contracts['v1.drafts.compare'].input.safeParse({ obligationKey: 'a:b:c', from: 1, to: 2 })
        .success,
    ).toBe(true);
    expect(
      contracts['v1.drafts.compare'].input.safeParse({ obligationKey: 'a:b:c', from: 0, to: 2 })
        .success,
    ).toBe(false);
  });
});

describe('v1.drafts.approve (F6)', () => {
  const approve = contracts['v1.drafts.approve'].input;
  const valid = {
    obligationKey: 'a:b:c',
    version: 3,
    contentHash: 'a'.repeat(64),
    role: 'legal',
    attested: true,
    comment: null,
    idempotencyKey: KEY,
  };

  it('takes the version and hash the approver saw, the role, the attestation and a comment', () => {
    expect(approve.safeParse(valid).success).toBe(true);
    expect(approve.parse({ ...valid, comment: '  Checked.  ' }).comment).toBe('Checked.');
  });

  it('refuses an approval without the attestation, a bad hash, a long comment and unknown keys', () => {
    expect(approve.safeParse({ ...valid, attested: false }).success).toBe(false);
    expect(approve.safeParse({ ...valid, contentHash: 'xyz' }).success).toBe(false);
    expect(approve.safeParse({ ...valid, comment: 'x'.repeat(1001) }).success).toBe(false);
    expect(approve.safeParse({ ...valid, role: 'auditor', by: 'x' }).success).toBe(false);
  });

  it('answers with the drafts view, whose notice may carry its approval status', () => {
    const selected = SAMPLE_DRAFTS.selected;
    if (!selected) throw new Error('sample drafts open a notice');
    const view = {
      ...SAMPLE_DRAFTS,
      obligations: SAMPLE_DRAFTS.obligations.map((o) => ({ ...o, approval: 'awaiting' as const })),
      selected: {
        ...selected,
        approval: {
          required: ['legal' as const],
          approvals: [
            {
              version: 1,
              role: 'legal' as const,
              by: 'acc-priya',
              at: '2026-11-14T02:30:00.000Z',
              comment: null,
            },
          ],
          canApproveAs: [],
          blocked: 'four_eyes' as const,
        },
      },
    };
    expect(contracts['v1.drafts.approve'].output.parse(view)).toEqual(view);
  });
});

describe('v1.drafts.withdrawApproval (F6.2 R1)', () => {
  const withdraw = contracts['v1.drafts.withdrawApproval'].input;
  const valid = {
    obligationKey: 'a:b:c',
    version: 3,
    role: 'legal',
    reason: '  Wrong member state in 2.6.  ',
    idempotencyKey: KEY,
  };

  it('takes the version, the role and the reason, trimmed', () => {
    expect(withdraw.parse(valid).reason).toBe('Wrong member state in 2.6.');
  });

  it('refuses a blank or long reason and unknown keys', () => {
    expect(withdraw.safeParse({ ...valid, reason: '  ' }).success).toBe(false);
    expect(withdraw.safeParse({ ...valid, reason: 'x'.repeat(1001) }).success).toBe(false);
    expect(withdraw.safeParse({ ...valid, by: 'acc-priya' }).success).toBe(false);
  });
});

describe('v1.drafts.requestApproval (F6.2 R2)', () => {
  const request = contracts['v1.drafts.requestApproval'];

  it('takes the version to approve, and answers whether Jira notified anyone', () => {
    expect(
      request.input.safeParse({ obligationKey: 'a:b:c', version: 3, idempotencyKey: KEY }).success,
    ).toBe(true);
    expect(request.input.safeParse({ obligationKey: 'a:b:c', version: 3 }).success).toBe(false);
    expect(request.output.safeParse({ drafts: SAMPLE_DRAFTS, notified: true }).success).toBe(true);
  });

  it('lets the drafts view carry withdrawals, the last request and whether one can be made', () => {
    const selected = SAMPLE_DRAFTS.selected;
    if (!selected) throw new Error('sample drafts open a notice');
    const at = '2026-11-14T02:30:00.000Z';
    const view = {
      ...SAMPLE_DRAFTS,
      selected: {
        ...selected,
        approval: {
          required: ['legal' as const],
          approvals: [],
          canApproveAs: [],
          blocked: 'four_eyes' as const,
          withdrawals: [
            { version: 1, role: 'legal' as const, by: 'acc-priya', at, reason: 'Wrong state.' },
          ],
          requested: { version: 1, by: 'acc-tomasz', at, mentioned: ['acc-priya'] },
          canRequest: false,
        },
      },
    };
    expect(contracts['v1.drafts.get'].output.parse(view)).toEqual(view);
  });
});
