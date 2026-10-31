export type RedactionKind = 'card' | 'iban' | 'email' | 'phone';

/** Something in free text that should not leave the incident unreviewed (F5 D7). */
export interface RedactionFinding {
  readonly kind: RedactionKind;
  readonly start: number;
  readonly end: number;
}

// Cards and IBANs are found among groups of characters separated by a single
// space or dash, trying every run of whole groups and confirming each by its
// own check digits: so a card next to a date is still found, while an order
// number is never read as a card and a date never as a phone number.
const DIGIT_GROUP = /\d+/g;
const IBAN_GROUP = /[A-Z0-9]+/g;
const EMAIL = /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g;
// International numbers only (+ or 00 then 7–15 digits): local formats look too
// much like times, counts and references to flag without false alarms.
const PHONE = /(?:\+|\b00)\d(?:[ ()-]?\d){6,14}\b/g;

const digits = (text: string) => text.replaceAll(/\D/g, '');

function luhn(number: string): boolean {
  let sum = 0;
  for (let i = 0; i < number.length; i += 1) {
    let digit = Number(number[number.length - 1 - i]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

/** ISO 13616: move the first four characters to the end, letters to numbers, mod 97 is 1. */
function ibanValid(candidate: string): boolean {
  const compact = candidate.replaceAll(' ', '');
  const rearranged = compact.slice(4) + compact.slice(0, 4);
  let remainder = 0;
  for (const char of rearranged) {
    const value = /\d/.test(char) ? char : String(char.charCodeAt(0) - 55);
    for (const digit of value) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}

/**
 * Runs of whole groups (separated by one space or dash) that pass `valid`,
 * longest first from each starting group, never overlapping.
 */
function groupRuns(
  text: string,
  pattern: RegExp,
  kind: RedactionKind,
  valid: (run: string) => boolean,
): RedactionFinding[] {
  interface Group {
    readonly start: number;
    readonly end: number;
  }
  // Chains of groups joined by exactly one space or dash.
  const chains: Group[][] = [];
  for (const m of text.matchAll(pattern)) {
    const group = { start: m.index, end: m.index + m[0].length };
    const chain = chains.at(-1);
    const previous = chain?.at(-1);
    const joined =
      previous !== undefined &&
      group.start - previous.end === 1 &&
      /[ -]/.test(text.charAt(previous.end));
    if (chain && joined) chain.push(group);
    else chains.push([group]);
  }
  const found: RedactionFinding[] = [];
  for (const chain of chains) {
    let i = 0;
    while (i < chain.length) {
      const from = chain.slice(i);
      let taken = 0;
      for (let n = from.length; n > 0 && taken === 0; n -= 1) {
        const run = from.slice(0, n);
        const start = Math.min(...run.map((g) => g.start));
        const end = Math.max(...run.map((g) => g.end));
        if (end - start <= 40 && valid(text.slice(start, end))) {
          found.push({ kind, start, end });
          taken = n;
        }
      }
      i += Math.max(taken, 1);
    }
  }
  return found;
}

function matches(text: string, pattern: RegExp, kind: RedactionKind): RedactionFinding[] {
  return [...text.matchAll(pattern)].map((m) => ({
    kind,
    start: m.index,
    end: m.index + m[0].length,
  }));
}

/**
 * Card numbers (Luhn-valid), IBANs (check digits valid), email addresses and
 * international phone numbers in a field's text. A contact field may hold an
 * email address or a phone number; a card or an IBAN is flagged everywhere.
 */
export function scanForRedaction(
  text: string,
  field: { readonly contact: boolean },
): RedactionFinding[] {
  const cards = groupRuns(text, DIGIT_GROUP, 'card', (run) => {
    const n = digits(run).length;
    return n >= 13 && n <= 19 && luhn(digits(run));
  });
  const ibans = groupRuns(text, IBAN_GROUP, 'iban', (run) => {
    const compact = run.replaceAll(/[ -]/g, '');
    return (
      /^[A-Z]{2}\d{2}/.test(compact) &&
      compact.length >= 15 &&
      compact.length <= 34 &&
      ibanValid(compact)
    );
  });
  const contacts = field.contact
    ? []
    : [...matches(text, EMAIL, 'email'), ...matches(text, PHONE, 'phone')];
  // One stretch of text is reported once, by the first kind that claims it.
  const found: RedactionFinding[] = [];
  for (const finding of [...cards, ...ibans, ...contacts]) {
    if (!found.some((f) => finding.start < f.end && f.start < finding.end)) found.push(finding);
  }
  return found.toSorted((a, b) => a.start - b.start);
}

const MASK: Record<RedactionKind, string> = {
  card: '[card number removed]',
  iban: '[IBAN removed]',
  email: '[email address removed]',
  phone: '[phone number removed]',
};

/** The text with each finding replaced by a note of what was removed. */
export function maskFindings(text: string, findings: readonly RedactionFinding[]): string {
  let masked = text;
  for (const finding of findings.toSorted((a, b) => b.start - a.start)) {
    masked = masked.slice(0, finding.start) + MASK[finding.kind] + masked.slice(finding.end);
  }
  return masked;
}
