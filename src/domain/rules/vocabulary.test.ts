import { JURISDICTIONS, SECTOR_TAGS } from '@clockwork/shared/rules';
import { describe, expect, it } from 'vitest';
import { BUILTIN_REGIMES, BUILTIN_TEMPLATES, DEMO_PROFILE } from './builtin';

// The editor offers only what the vocabularies list (F1.1 P9), so a tag a rule
// tests but the vocabulary lacks could never be chosen, and its regime never apply.
function testedValues(node: unknown, fact: string, found = new Set<string>()): Set<string> {
  if (Array.isArray(node)) {
    for (const item of node) testedValues(item, fact, found);
  } else if (typeof node === 'object' && node !== null) {
    const record = node as Record<string, unknown>;
    if (record['fact'] === fact && Array.isArray(record['value'])) {
      for (const value of record['value']) found.add(String(value));
    }
    if (record['source'] === fact && typeof record['map'] === 'object' && record['map'] !== null) {
      for (const key of Object.keys(record['map'])) found.add(key);
    }
    for (const value of Object.values(record)) testedValues(value, fact, found);
  }
  return found;
}

describe('profile vocabularies cover the built-in rules (F1.1 P9)', () => {
  const rules = [...BUILTIN_REGIMES, ...BUILTIN_TEMPLATES];

  it('offers every sector tag a regime, template or the demo profile uses', () => {
    const offered = new Set(SECTOR_TAGS.map((tag) => tag.id));
    const used = testedValues(rules, 'entity.sectorTags');
    for (const entity of DEMO_PROFILE.entities) for (const tag of entity.sectorTags) used.add(tag);
    expect([...used].filter((tag) => !offered.has(tag))).toEqual([]);
  });

  it('offers every jurisdiction a regime tests', () => {
    const offered = new Set<string>(JURISDICTIONS.map((j) => j.id));
    const used = testedValues(rules, 'entity.jurisdictions');
    expect(used.size).toBeGreaterThan(0);
    expect([...used].filter((j) => !offered.has(j))).toEqual([]);
  });
});
