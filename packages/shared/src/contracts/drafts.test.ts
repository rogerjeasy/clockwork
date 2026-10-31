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
