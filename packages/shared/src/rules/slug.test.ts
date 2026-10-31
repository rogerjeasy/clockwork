import { describe, expect, it } from 'vitest';
import { slugSchema } from './common';
import { uniqueSlug } from './slug';

describe('uniqueSlug', () => {
  it('derives a stable slug from a name, unique among those taken', () => {
    expect(uniqueSlug('Northwind Payments Ltd', [])).toBe('northwind-payments-ltd');
    expect(uniqueSlug('Société Générale', [])).toBe('societe-generale');
    expect(uniqueSlug('3D Secure Ltd', [])).toBe('d-secure-ltd');
    expect(uniqueSlug('***', [], 'entity')).toBe('entity');
    expect(uniqueSlug('***', [])).toBe('item');
    expect(uniqueSlug('Acme', ['acme', 'acme-2'])).toBe('acme-3');
  });

  it('always makes a valid slug', () => {
    for (const name of ['Acme Ltd', 'MSA §12.3', '  x  ', 'Ünïcode café 9']) {
      expect(slugSchema.safeParse(uniqueSlug(name, [])).success).toBe(true);
    }
  });
});
