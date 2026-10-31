import { DateTime } from 'luxon';

// Intl only knows some zone abbreviations per locale (en-GB has CET/BST,
// en-US has EST/EDT, en-AU has AEDT), so try each before falling back.
const LABEL_LOCALES = ['en-GB', 'en-US', 'en-AU'] as const;
const OFFSET_STYLE_NAME = /^GMT[+-]/;

function fromUtc(iso: string): DateTime {
  return DateTime.fromISO(iso, { zone: 'utc' });
}

/** True when `value` is an ISO-8601 instant in UTC (`Z` suffix) naming a real date and time. */
export function isUtcInstant(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}T[^Z]*Z$/.test(value) && fromUtc(value).isValid;
}

/**
 * Converts a timestamp that carries an explicit offset (Jira sends
 * `2026-11-14T05:44:00.000+0100`) to a UTC instant. Returns null when the value
 * has no offset, because its zone would be a guess.
 */
export function toUtcInstant(value: string): string | null {
  if (!/(Z|[+-]\d{2}:?\d{2})$/.test(value)) return null;
  const parsed = DateTime.fromISO(value, { setZone: true });
  return parsed.isValid ? parsed.toUTC().toISO() : null;
}

/**
 * Chooses a zone label from the names Intl produced for each locale: the first
 * real abbreviation, else `GMT` for zero offset, else `UTC±hh:mm`. Pure, so the
 * browser-only case (Chromium has no "GMT" for Europe/Dublin) is testable in Node.
 */
export function pickZoneLabel(
  names: readonly string[],
  offsetMinutes: number,
  offsetText: string,
): string {
  const named = names.find((name) => !OFFSET_STYLE_NAME.test(name));
  if (named !== undefined) return named;
  return offsetMinutes === 0 ? 'GMT' : `UTC${offsetText}`;
}

/**
 * The short label for `zone` at instant `iso`: `CET`, `BST`, `EST`, `AEDT`,
 * `GMT` for zero-offset civil time, or `UTC+05:30` where no common abbreviation exists.
 */
export function zoneLabel(iso: string, zone: string): string {
  const local = fromUtc(iso).setZone(zone);
  if (!local.isValid || local.zone.isUniversal) return 'UTC';
  const names = LABEL_LOCALES.map((locale) => local.setLocale(locale).toFormat('ZZZZ'));
  return pickZoneLabel(names, local.offset, local.toFormat('ZZ'));
}

/**
 * Formats an instant for people, as DESIGN.md §7 specifies:
 * `2026-11-14 05:44 CET (04:44 UTC)`. The UTC part carries its own date when it
 * differs from the local date. Unknown zones fall back to plain UTC.
 */
export function formatDual(iso: string, zone: string): string {
  const utc = fromUtc(iso);
  const local = utc.setZone(zone);
  if (!local.isValid || local.zone.isUniversal) return `${utc.toFormat('yyyy-MM-dd HH:mm')} UTC`;
  const utcPart = utc.toFormat(
    local.toISODate() === utc.toISODate() ? 'HH:mm' : 'yyyy-MM-dd HH:mm',
  );
  return `${local.toFormat('yyyy-MM-dd HH:mm')} ${zoneLabel(iso, zone)} (${utcPart} UTC)`;
}

/** `2 hours ago`, `in 30 minutes`: always shown next to an absolute time, never alone. */
export function formatRelative(iso: string, nowIso: string): string {
  const at = fromUtc(iso);
  const now = fromUtc(nowIso);
  // Server and browser clocks differ by seconds; "in 2 seconds" would be noise.
  if (at.isValid && now.isValid && Math.abs(at.diff(now).as('seconds')) < 60) return 'just now';
  return at.toRelative({ base: now, locale: 'en-GB' }) ?? '';
}

/** A calendar date with its weekday, such as `Fri 2026-11-27`. */
export function formatPlainDate(isoDate: string): string {
  return DateTime.fromISO(isoDate, { zone: 'utc' }).setLocale('en-GB').toFormat('ccc yyyy-MM-dd');
}
