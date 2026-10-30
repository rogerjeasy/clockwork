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

  it('v1.incident.getSummary takes no input fields and rejects unknown keys', () => {
    const { input } = contracts['v1.incident.getSummary'];
    expect(input.parse({})).toEqual({});
    expect(input.safeParse({ issueKey: 'INC-1' }).success).toBe(false);
  });

  it('v1.incident.getSummary returns the issue key and the awareness anchor with its source', () => {
    const { output } = contracts['v1.incident.getSummary'];
    const value = {
      issueKey: 'INC-1',
      awareness: { at: '2026-11-14T04:44:00.000Z', source: 'created' },
    };
    expect(output.parse(value)).toEqual(value);
    expect(
      output.safeParse({ ...value, awareness: { at: 'yesterday', source: 'created' } }).success,
    ).toBe(false);
    expect(output.safeParse({ ...value, issueKey: 'not a key' }).success).toBe(false);
  });
});
