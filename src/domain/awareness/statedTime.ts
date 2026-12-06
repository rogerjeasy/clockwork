import { addDaysToDate, atLocalTime, localDateOf, toEpochMs } from '@clockwork/shared/time';

// Responders write when they first knew ("paged at 00:58 UTC") long before
// anyone records awareness. Clockwork reads only explicit, zoned times: a time
// without a zone would be a guess, and a guessed anchor is worse than none.

/** A time a person wrote, with the words it was read from. */
export interface StatedTime {
  readonly at: string;
  /** Offset of the match in the text, which keeps ids stable across reads. */
  readonly index: number;
  readonly quote: string;
}

const MAX_QUOTE = 200;

// 2026-12-06T00:58:00Z, 2026-12-06T00:58+01:00
const ISO = /\b(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})/g;
// Abbreviations that each name one fixed offset. Ambiguous ones (IST, CST)
// stay out: a guessed zone is a guessed anchor.
const ABBREVIATIONS: Readonly<Record<string, string>> = {
  CEST: 'UTC+2:00',
  CET: 'UTC+1:00',
  EEST: 'UTC+3:00',
  EET: 'UTC+2:00',
  WEST: 'UTC+1:00',
  WET: 'UTC+0:00',
  BST: 'UTC+1:00',
  EDT: 'UTC-4:00',
  EST: 'UTC-5:00',
  PDT: 'UTC-7:00',
  PST: 'UTC-8:00',
};

// [2026-12-06 ]00:58[:00] UTC | GMT | Z | +01:00 | CET
const CLOCK = new RegExp(
  String.raw`\b(?:(\d{4}-\d{2}-\d{2})[ ,]+)?([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?\s*(UTC[+-]\d{1,2}(?::?\d{2})?|UTC|GMT|Z\b|[+-]\d{2}:?\d{2}|(?:${Object.keys(ABBREVIATIONS).join('|')})\b)`,
  'gi',
);

/** The zone a matched token names: UTC, or a fixed offset such as `UTC+1:00`. */
function zoneOf(token: string): string {
  const offset = /([+-])(\d{1,2}):?(\d{2})?$/.exec(token);
  return offset ? `UTC${String(offset[1])}${String(Number(offset[2]))}:${pad(offset[3])}` : 'UTC';
}

/** A clock time's zone; an abbreviation counts only as written, in capitals. */
function clockZone(token: string): string | null {
  if (/^(?:UTC|GMT|Z)$/i.test(token) || !/^[a-z]+$/i.test(token)) return zoneOf(token);
  return ABBREVIATIONS[token] ?? null;
}

function quoteAround(text: string, start: number, end: number): string {
  // The sentence holding the time: enough for a reader to judge it.
  const before = text.lastIndexOf('.', start);
  const after = text.indexOf('.', end);
  const from = before === -1 ? 0 : before + 1;
  const to = after === -1 ? text.length : after + 1;
  const sentence = text.slice(from, to).replace(/\s+/g, ' ').trim();
  return sentence.length <= MAX_QUOTE ? sentence : `${sentence.slice(0, MAX_QUOTE - 1)}…`;
}

function pad(value: string | undefined): string {
  return (value ?? '00').padStart(2, '0');
}

/**
 * The explicit, zoned instants a person wrote in `text`, which was written at
 * `writtenAt`. A time without a date takes the day it was written in its own
 * zone, or the day before when that would put it after the writing.
 */
export function statedTimes(text: string, writtenAt: string): readonly StatedTime[] {
  const found = new Map<number, StatedTime>();
  // A clock time inside an ISO instant already read is the same time.
  const spans: (readonly [number, number])[] = [];
  for (const match of text.matchAll(ISO)) {
    const [whole, day, hh, mm, ss, zone] = match;
    const at = atLocalTime(String(day), `${pad(hh)}:${pad(mm)}:${pad(ss)}`, zoneOf(String(zone)));
    spans.push([match.index, match.index + whole.length]);
    found.set(match.index, {
      at,
      index: match.index,
      quote: quoteAround(text, match.index, match.index + whole.length),
    });
  }
  for (const match of text.matchAll(CLOCK)) {
    if (spans.some(([start, end]) => match.index + match[0].length > start && match.index < end)) {
      continue;
    }
    const [whole, day, hh, mm, ss, zoneToken] = match;
    const zone = clockZone(String(zoneToken));
    // Lowercase "est" or "west" is a word, not a zone.
    if (zone === null) continue;
    const time = `${pad(hh)}:${pad(mm)}:${pad(ss)}`;
    let at = atLocalTime(day ?? localDateOf(writtenAt, zone), time, zone);
    if (day === undefined && toEpochMs(at) > toEpochMs(writtenAt)) {
      at = atLocalTime(addDaysToDate(localDateOf(writtenAt, zone), -1), time, zone);
    }
    found.set(match.index, {
      at,
      index: match.index,
      quote: quoteAround(text, match.index, match.index + whole.length),
    });
  }
  return [...found.values()].sort((a, b) => a.index - b.index);
}
