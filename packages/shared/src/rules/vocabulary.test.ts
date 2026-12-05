import { describe, expect, it } from 'vitest';
import { slugSchema } from './common';
import {
  CALENDAR_LABELS,
  COUNTRY_CODES,
  JURISDICTIONS,
  SECTOR_TAG_GROUPS,
  SECTOR_TAGS,
  sectorTagLabel,
} from './vocabulary';

describe('profile vocabularies (F1.1 P9)', () => {
  it('names each sector tag once, as a slug, in a known group', () => {
    const ids = SECTOR_TAGS.map((tag) => tag.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const tag of SECTOR_TAGS) {
      expect(slugSchema.safeParse(tag.id).success).toBe(true);
      expect(Object.keys(SECTOR_TAG_GROUPS)).toContain(tag.group);
    }
  });

  it('labels a stored tag the vocabulary lacks as it was written', () => {
    expect(sectorTagLabel('payment_institution')).toBe('Payment institution');
    expect(sectorTagLabel('legacy_tag')).toBe('legacy_tag');
  });

  it('lists every ISO 3166 alpha-2 country once', () => {
    expect(COUNTRY_CODES).toHaveLength(249);
    expect(new Set(COUNTRY_CODES).size).toBe(249);
    for (const code of COUNTRY_CODES) expect(code).toMatch(/^[A-Z]{2}$/);
  });

  it('labels every calendar and jurisdiction', () => {
    expect(Object.keys(CALENDAR_LABELS).toSorted()).toEqual([
      'ie-public',
      'us-federal',
      'weekends',
    ]);
    expect(JURISDICTIONS.map((j) => j.id)).toEqual(['EU', 'UK', 'US', 'AU', 'CA', 'IN', 'SG']);
  });
});
