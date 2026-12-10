// What a notice says the same way in the panel and in an exported file (F5.2):
// one catalogue, so the PDF and the Drafts tab never word a thing differently.

/** Whether a field's value answers anything: null, an empty list and blank text do not (F5 §4). */
export function isUnanswered(value: string | number | boolean | readonly string[] | null): boolean {
  if (value === null) return true;
  if (typeof value === 'string') return value.trim() === '';
  return Array.isArray(value) && value.length === 0;
}

export const NOTICE_COPY = {
  requirement: { mandatory: 'Required', conditional: 'When it applies', optional: 'Optional' },
  empty: '—',
  yes: 'Yes',
  no: 'No',
  masked: (n: number) =>
    n === 1
      ? '1 flagged detail was masked in the file.'
      : `${String(n)} flagged details were masked in the file.`,
  approvedBy: (name: string, role: string, at: string) => `Approved by ${name} as ${role}, ${at}.`,
  /** An approval of demo data whose author approved it, four-eyes waived (ADR-52). */
  approvedByWaived: (name: string, role: string, at: string) =>
    `Approved by ${name} as ${role}, ${at}, with four-eyes waived on demo data.`,
  awaitingApproval: (roles: string) => `Not yet approved by: ${roles}.`,
  noApproval: 'No approval is required for this notice.',
  /** Every file made from a demo incident says so (F12, ADR-38). */
  demo: 'DEMO DATA — not a real filing',
  approximated:
    'Some characters are written without accents or as "?" in the PDF; the JSON export has the exact text.',
} as const;
