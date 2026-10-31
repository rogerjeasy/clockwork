import { describe, expect, it } from 'vitest';
import { fieldName } from './format';

describe('fieldName', () => {
  it('shows the law’s field number where the form has one, and only the label otherwise', () => {
    expect(fieldName({ id: '2.4', label: 'Description' })).toBe('2.4 Description');
    expect(fieldName({ id: 'what_happened', label: 'What happened' })).toBe('What happened');
  });
});
