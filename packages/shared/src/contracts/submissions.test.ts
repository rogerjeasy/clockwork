import { describe, expect, it } from 'vitest';
import { SAMPLE_BOARD } from '../testing/sampleBoard';
import { contracts } from './registry';

const KEY = '5f0c6a8e-3b7d-4c2a-9e1f-2d4b6a8c0e1f';
const { input, output } = contracts['v1.obligations.recordSubmission'];
const valid = {
  obligationKey: 'northwind-payments:eu-dora:initial',
  submittedAt: '2026-11-14T05:40:00.000Z',
  channel: 'portal',
  reference: 'CBI-2026-0412',
  idempotencyKey: KEY,
};

describe('v1.obligations.recordSubmission', () => {
  it('takes the stated time, the channel and the regulator’s reference', () => {
    expect(input.parse(valid)).toEqual(valid);
    expect(input.parse({ ...valid, reference: null }).reference).toBeNull();
    expect(input.parse({ ...valid, reference: '  CBI-1  ' }).reference).toBe('CBI-1');
  });

  it('refuses an unknown channel, a time that is not a UTC instant, and unknown fields', () => {
    expect(input.safeParse({ ...valid, channel: 'fax' }).success).toBe(false);
    expect(input.safeParse({ ...valid, submittedAt: '2026-11-14 05:40' }).success).toBe(false);
    expect(input.safeParse({ ...valid, reference: 'x'.repeat(201) }).success).toBe(false);
    expect(input.safeParse({ ...valid, recordedAt: valid.submittedAt }).success).toBe(false);
  });

  it('answers with the board, whose obligations may carry their submission and actions', () => {
    const [first] = SAMPLE_BOARD.obligations;
    if (!first) throw new Error('sample board has an obligation');
    const submitted = {
      ...first,
      state: 'submitted' as const,
      submission: {
        submittedAt: '2026-11-14T05:40:00.000Z',
        recordedAt: '2026-11-14T05:52:00.000Z',
        recordedBy: 'acc-tomasz',
        channel: 'portal' as const,
        reference: null,
      },
      actions: { recordSubmission: false },
    };
    expect(output.parse({ ...SAMPLE_BOARD, obligations: [submitted] }).obligations[0]).toEqual(
      submitted,
    );
    // Older boards, without either field, still read.
    expect(output.safeParse(SAMPLE_BOARD).success).toBe(true);
  });

  it('takes the reason a notice was filed without its approvals (F6 A5)', () => {
    const reason = 'Legal unreachable before the deadline.';
    expect(input.parse({ ...valid, withoutApproval: { reason } }).withoutApproval).toEqual({
      reason,
    });
    expect(input.safeParse({ ...valid, withoutApproval: { reason: ' ' } }).success).toBe(false);
    expect(
      input.safeParse({ ...valid, withoutApproval: { reason: 'x'.repeat(1001) } }).success,
    ).toBe(false);
  });

  it('answers with obligations that carry their approval and an unapproved filing (F6 A5, A9)', () => {
    const [first] = SAMPLE_BOARD.obligations;
    if (!first) throw new Error('sample board has an obligation');
    const filed = {
      ...first,
      approval: {
        version: 3,
        approved: [{ role: 'legal' as const, by: 'acc-priya', at: '2026-11-14T02:30:00.000Z' }],
      },
      submission: {
        submittedAt: '2026-11-14T05:40:00.000Z',
        recordedAt: '2026-11-14T05:52:00.000Z',
        recordedBy: 'acc-tomasz',
        channel: 'portal' as const,
        reference: null,
        unapproved: { roles: ['legal' as const], reason: 'Legal unreachable.' },
      },
    };
    expect(output.parse({ ...SAMPLE_BOARD, obligations: [filed] }).obligations[0]).toEqual(filed);
  });
});
