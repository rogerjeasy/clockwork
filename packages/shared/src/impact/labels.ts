import type { Criticality, DataCategory } from './catalogue';

/**
 * The 27 EU member states (ISO 3166 alpha-2), for regimes that count
 * "member states" affected, such as DORA's geographical-spread criterion.
 * Greece is `GR` here; the EU's own `EL` is not an ISO code.
 */
export const EU_MEMBER_STATES = [
  'AT',
  'BE',
  'BG',
  'CY',
  'CZ',
  'DE',
  'DK',
  'EE',
  'ES',
  'FI',
  'FR',
  'GR',
  'HR',
  'HU',
  'IE',
  'IT',
  'LT',
  'LU',
  'LV',
  'MT',
  'NL',
  'PL',
  'PT',
  'RO',
  'SE',
  'SI',
  'SK',
] as const;

const MEMBERS: ReadonlySet<string> = new Set(EU_MEMBER_STATES);

/** Whether an ISO 3166 alpha-2 code is an EU member state. */
export function isEuMemberState(country: string): boolean {
  return MEMBERS.has(country);
}

/** How each data category is named, and the rule that makes it matter. */
export const DATA_CATEGORY_LABELS = {
  personal: { label: 'Personal data', basis: 'GDPR Art. 4(1)' },
  special_category: { label: 'Special category data', basis: 'GDPR Art. 9' },
  health: { label: 'Health information (PHI)', basis: 'HIPAA 45 CFR 160.103' },
  cardholder: { label: 'Cardholder data', basis: 'PCI DSS v4.0.1' },
  financial_account: { label: 'Financial account data', basis: 'DORA Art. 18(1)' },
  authentication: { label: 'Authentication credentials', basis: 'NIS2 Art. 21(2)' },
} as const satisfies Record<DataCategory, { label: string; basis: string }>;

/** How each criticality is named. */
export const CRITICALITY_LABELS = {
  critical: 'Critical',
  standard: 'Standard',
} as const satisfies Record<Criticality, string>;
