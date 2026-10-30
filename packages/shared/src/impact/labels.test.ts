import { describe, expect, it } from 'vitest';
import { CRITICALITIES, DATA_CATEGORIES } from './catalogue';
import {
  CRITICALITY_LABELS,
  DATA_CATEGORY_LABELS,
  EU_MEMBER_STATES,
  isEuMemberState,
} from './labels';

describe('EU member states', () => {
  it('lists the 27 member states once each', () => {
    expect(EU_MEMBER_STATES).toHaveLength(27);
    expect(new Set(EU_MEMBER_STATES).size).toBe(27);
  });

  it.each(['IE', 'DE', 'FR', 'NL', 'ES', 'CY', 'HR'])('counts %s as a member state', (country) => {
    expect(isEuMemberState(country)).toBe(true);
  });

  // The UK left in 2020; EEA and EFTA states are not members.
  it.each(['GB', 'UK', 'NO', 'CH', 'IS', 'US'])('does not count %s', (country) => {
    expect(isEuMemberState(country)).toBe(false);
  });
});

describe('labels', () => {
  it('names every data category with the rule that cares about it', () => {
    for (const category of DATA_CATEGORIES) {
      expect(DATA_CATEGORY_LABELS[category].label).not.toBe('');
      expect(DATA_CATEGORY_LABELS[category].basis).not.toBe('');
    }
  });

  it('names every criticality', () => {
    for (const criticality of CRITICALITIES) expect(CRITICALITY_LABELS[criticality]).not.toBe('');
  });
});
