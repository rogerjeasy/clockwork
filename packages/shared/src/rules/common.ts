import { z } from 'zod';

/** Lower-case identifiers used across rule documents and profiles. */
export const slugSchema = z.string().regex(/^[a-z][a-z0-9_-]*$/, 'Must be a lower-case slug');

/** An ISO 3166 alpha-2 country code, such as `IE`. */
export const countryCodeSchema = z.string().regex(/^[A-Z]{2}$/, 'Must be an ISO 3166 alpha-2 code');

/**
 * Business-day calendars the engine can compute: weekends plus a country's
 * nationwide holidays. Regional holidays are not in any of them (ADR-47).
 */
export const calendarIdSchema = z.enum([
  'weekends',
  'us-federal',
  'ie-public',
  'uk-ew',
  'at-public',
  'be-public',
  'de-national',
  'dk-public',
  'es-national',
  'fi-public',
  'fr-public',
  'it-public',
  'lu-public',
  'nl-public',
  'pl-public',
  'pt-public',
  'se-public',
]);
export type CalendarId = z.infer<typeof calendarIdSchema>;

/** Values that occur more than once, each reported once per extra occurrence. */
export function duplicates(values: readonly string[]): string[] {
  return values.filter((value, index) => values.indexOf(value) !== index);
}
