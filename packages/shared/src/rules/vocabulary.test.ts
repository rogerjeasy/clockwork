import { describe, expect, it } from 'vitest';
import { slugSchema } from './common';
import {
  CALENDAR_LABELS,
  calendarForCountry,
  COUNTRY_CALENDARS,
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
      'at-public',
      'be-public',
      'de-national',
      'dk-public',
      'es-national',
      'fi-public',
      'fr-public',
      'ie-public',
      'it-public',
      'lu-public',
      'nl-public',
      'pl-public',
      'pt-public',
      'se-public',
      'uk-ew',
      'us-federal',
      'weekends',
    ]);
    expect(JURISDICTIONS.map((j) => j.id)).toEqual(['EU', 'UK', 'US', 'AU', 'CA', 'IN', 'SG']);
  });

  it("defaults an entity's calendar to its country's, and to weekends where there is none", () => {
    expect(calendarForCountry('DE')).toBe('de-national');
    expect(calendarForCountry('GB')).toBe('uk-ew');
    expect(calendarForCountry('IE')).toBe('ie-public');
    expect(calendarForCountry('US')).toBe('us-federal');
    expect(calendarForCountry('SG')).toBe('weekends');
    expect(calendarForCountry('')).toBe('weekends');
  });

  it('maps only known countries, and every national calendar from one country', () => {
    for (const country of Object.keys(COUNTRY_CALENDARS)) expect(COUNTRY_CODES).toContain(country);
    const national = Object.keys(CALENDAR_LABELS).filter((id) => id !== 'weekends');
    expect(Object.values(COUNTRY_CALENDARS).toSorted()).toEqual(national.toSorted());
  });
});
