// The Legal Entity Identifier (ISO 17442-1:2020): 18 upper-case letters and
// digits, then two check digits under ISO 7064 MOD 97-10, the scheme IBANs use.
// DORA ITS 2025/302 fields 1.3 and 1.14 ask for it.

const LEI = /^[A-Z0-9]{18}[0-9]{2}$/;
const PREFIX = /^[A-Z0-9]{18}$/;

/** The remainder mod 97 of the number a code spells, letters counting A = 10 to Z = 35. */
function mod97(code: string): number {
  let remainder = 0;
  for (const char of code) {
    // A letter adds two digits, a digit one; both fit in an ordinary number.
    const value = Number.parseInt(char, 36);
    remainder = (remainder * (value > 9 ? 100 : 10) + value) % 97;
  }
  return remainder;
}

/** Whether a value is a well-formed LEI whose check digits are right. */
export function isLei(value: string): boolean {
  return LEI.test(value) && mod97(value) === 1;
}

/**
 * The two check digits that complete an LEI's first 18 characters, such as
 * when making fictional but well-formed LEIs for demo data.
 */
export function leiCheckDigits(prefix: string): string {
  if (!PREFIX.test(prefix)) throw new RangeError('An LEI starts with 18 letters and digits.');
  return String(98 - mod97(`${prefix}00`)).padStart(2, '0');
}
