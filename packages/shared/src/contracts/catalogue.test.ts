import { describe, expect, it } from 'vitest';
import { changeCatalogue } from './v1/catalogue';

const KEY = '5b6f0b1e-2a3c-4d5e-8f90-123456789abc';
const input = (change: unknown) =>
  changeCatalogue.input.safeParse({ change, expectedVersion: 0, idempotencyKey: KEY }).success;

describe('v1.catalogue.change (F1.2 C3)', () => {
  it('takes one item to add or replace, validated as the catalogue holds it', () => {
    expect(
      input({
        kind: 'customer.upsert',
        customer: { id: 'acme', name: 'Acme Ltd', country: 'DE', orgId: '12' },
      }),
    ).toBe(true);
    expect(
      input({
        kind: 'customer.upsert',
        customer: { id: 'acme', name: 'Acme', country: 'Germany', orgId: null },
      }),
    ).toBe(false);
    expect(
      input({
        kind: 'contract.upsert',
        contract: {
          id: 'acme-msa',
          customerId: 'acme',
          noticeHours: 0,
          trigger: 'Breach',
          channel: 'Email',
          reference: 'MSA §1',
        },
      }),
    ).toBe(false);
  });

  it('takes an item to remove by id, and nothing else', () => {
    expect(input({ kind: 'service.remove', id: 'card-vault' })).toBe(true);
    expect(input({ kind: 'service.remove', id: 'card-vault', name: 'x' })).toBe(false);
    expect(input({ kind: 'everything.remove' })).toBe(false);
  });
});
