import { describe, expect, it } from 'vitest';
import { getRegime, MAX_RULE_DOCUMENT } from './v2/regimes';

const view = (document: string) =>
  getRegime.output.safeParse({
    document,
    here: { appliesTo: [], upcoming: [] },
    profile: true,
    entities: [],
  });

describe('v2.regimes.get (ADR-42)', () => {
  it('carries the rule document as text, so a fact a later version adds never breaks a reader', () => {
    const later = JSON.stringify({
      id: 'xx-later',
      applicability: { fact: 'incident.notYetInTheVocabulary', op: 'eq', value: true },
    });
    expect(view(later).success).toBe(true);
  });

  it('bounds the document', () => {
    expect(view('').success).toBe(false);
    expect(view('x'.repeat(MAX_RULE_DOCUMENT + 1)).success).toBe(false);
  });
});
