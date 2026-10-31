import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { DraftField } from './draft';
import { contentHash, diffFields } from './versions';

const sha256 = (input: string) => createHash('sha256').update(input).digest('hex');
const field = (
  value: DraftField['value'],
  origin: DraftField['origin'] = 'filled',
): DraftField => ({
  value,
  origin,
  sources: ['impact.memberStates'],
});

const NOTICE = {
  obligationKey: 'northwind-payments:eu-dora:initial',
  template: { id: 'eu-dora', version: '2026.10', report: 'initial' },
};

describe('contentHash (F5 D4)', () => {
  it('binds which notice and which form, so an approval can never match another (F6)', () => {
    const a = { '2.4': field('Card payments failing') };
    const other = { ...NOTICE, obligationKey: 'northwind-digital:eu-dora:initial' };
    const newer = { ...NOTICE, template: { ...NOTICE.template, version: '2027.01' } };
    expect(contentHash(NOTICE, a, sha256)).not.toBe(contentHash(other, a, sha256));
    expect(contentHash(NOTICE, a, sha256)).not.toBe(contentHash(newer, a, sha256));
  });

  it('binds to what the notice says, not to where values came from or field order', () => {
    const a = { '2.4': field('Card payments failing'), '2.9': field(['IE', 'DE']) };
    const b = {
      '2.9': { ...field(['IE', 'DE']), origin: 'edited' as const, sources: [] },
      '2.4': field('Card payments failing'),
    };
    expect(contentHash(NOTICE, a, sha256)).toBe(contentHash(NOTICE, b, sha256));
    expect(contentHash(NOTICE, a, sha256)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('changes with any value', () => {
    const a = { '2.4': field('Card payments failing') };
    expect(contentHash(NOTICE, a, sha256)).not.toBe(
      contentHash(NOTICE, { '2.4': field('Card payments failing.') }, sha256),
    );
  });
});

describe('diffFields', () => {
  it('lists each field whose value changed, in the order given; an absent field reads as empty', () => {
    const before = { '2.4': field('Down'), '2.9': field(['IE']), '2.11': field(null, 'missing') };
    const after = { '2.4': field('Down'), '2.9': field(['IE', 'DE']), '3.1': field('Root cause') };
    const fields = ['2.4', '2.9', '2.11', '3.1'].map((id) => ({ id, label: `Field ${id}` }));
    expect(diffFields(before, after, fields)).toEqual([
      { fieldId: '2.9', label: 'Field 2.9', before: ['IE'], after: ['IE', 'DE'] },
      { fieldId: '3.1', label: 'Field 3.1', before: null, after: 'Root cause' },
    ]);
  });
});
