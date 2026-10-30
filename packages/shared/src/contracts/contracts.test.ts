import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { defineContract } from './define';
import { contracts } from './registry';

describe('defineContract', () => {
  it('derives the versioned key from version, area and action', () => {
    const c = defineContract({
      version: 'v1',
      area: 'demo',
      action: 'ping',
      input: z.strictObject({}),
      output: z.null(),
    });
    expect(c.key).toBe('v1.demo.ping');
  });
});

describe('contract registry', () => {
  it('registers each contract under its own key', () => {
    for (const [key, contract] of Object.entries(contracts)) {
      expect(contract.key).toBe(key);
    }
  });
});
