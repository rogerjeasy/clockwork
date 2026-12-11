import type { CalendarId } from './common';

// What the Entity Profile editor offers (F1.1 P9): one list each, read by the
// editor and by the readiness check. A tag stored before it joined a list is
// kept and shown as written, so an older profile never loses a value.

/** How sector tags are grouped in the editor, by the law that names them. */
export const SECTOR_TAG_GROUPS = {
  financial: 'Financial entities (DORA Art. 2(1))',
  nis2: 'Essential and important entities (NIS2)',
  data: 'Personal data (GDPR)',
  securities: 'US securities (SEC)',
  uk: 'UK financial services',
  us_nydfs: 'New York financial services (NYDFS)',
  us_health: 'US health information (HIPAA)',
  us_critical: 'US critical infrastructure (CIRCIA)',
  // International regimes (ADR-42).
  uk_nis: 'UK network and information systems (NIS Regulations 2018)',
  canada: 'Canadian financial institutions (OSFI)',
  singapore: 'Singapore financial institutions (MAS)',
  australia: 'Australian critical infrastructure and businesses',
} as const;
export type SectorTagGroup = keyof typeof SECTOR_TAG_GROUPS;

export interface SectorTag {
  readonly id: string;
  readonly label: string;
  readonly group: SectorTagGroup;
}

/** Every sector tag a built-in regime or template tests, with how people read it. */
export const SECTOR_TAGS: readonly SectorTag[] = [
  { id: 'credit_institution', label: 'Credit institution', group: 'financial' },
  { id: 'payment_institution', label: 'Payment institution', group: 'financial' },
  { id: 'aisp', label: 'Account information service provider', group: 'financial' },
  { id: 'emi', label: 'Electronic money institution', group: 'financial' },
  { id: 'investment_firm', label: 'Investment firm', group: 'financial' },
  { id: 'casp', label: 'Crypto-asset service provider', group: 'financial' },
  { id: 'art_issuer', label: 'Issuer of asset-referenced tokens', group: 'financial' },
  { id: 'csd', label: 'Central securities depository', group: 'financial' },
  { id: 'ccp', label: 'Central counterparty', group: 'financial' },
  { id: 'trading_venue', label: 'Trading venue', group: 'financial' },
  { id: 'trade_repository', label: 'Trade repository', group: 'financial' },
  { id: 'aifm', label: 'Alternative investment fund manager', group: 'financial' },
  { id: 'ucits_manco', label: 'UCITS management company', group: 'financial' },
  { id: 'drsp', label: 'Data reporting service provider', group: 'financial' },
  { id: 'insurer', label: 'Insurance undertaking', group: 'financial' },
  { id: 'reinsurer', label: 'Reinsurance undertaking', group: 'financial' },
  {
    id: 'insurance_intermediary',
    label: 'Insurance or reinsurance intermediary',
    group: 'financial',
  },
  { id: 'iorp', label: 'Institution for occupational retirement provision', group: 'financial' },
  { id: 'cra', label: 'Credit rating agency', group: 'financial' },
  {
    id: 'benchmark_administrator',
    label: 'Administrator of critical benchmarks',
    group: 'financial',
  },
  { id: 'crowdfunding_provider', label: 'Crowdfunding service provider', group: 'financial' },
  { id: 'securitisation_repository', label: 'Securitisation repository', group: 'financial' },
  // Qualifiers, not sectors: DORA leaves these out of recurring incidents (RTS 2024/1772 Art. 8(2)).
  { id: 'microenterprise', label: 'Microenterprise (DORA Art. 3(60))', group: 'financial' },
  {
    id: 'simplified_ict_framework',
    label: 'Simplified ICT risk management framework (DORA Art. 16(1))',
    group: 'financial',
  },
  { id: 'nis2_essential', label: 'NIS2 essential entity', group: 'nis2' },
  { id: 'nis2_important', label: 'NIS2 important entity', group: 'nis2' },
  { id: 'digital_infrastructure', label: 'Digital infrastructure provider', group: 'nis2' },
  { id: 'managed_service_provider', label: 'Managed ICT service provider', group: 'nis2' },
  {
    id: 'managed_security_service_provider',
    label: 'Managed security service provider',
    group: 'nis2',
  },
  // NIS2 Art. 23(4), second subparagraph: its incident notification is due in 24 hours, not 72.
  { id: 'trust_service_provider', label: 'Trust service provider', group: 'nis2' },
  { id: 'gdpr_controller', label: 'GDPR controller', group: 'data' },
  { id: 'sec_registrant', label: 'SEC registrant (files Form 8-K)', group: 'securities' },
  { id: 'uk_fca_regulated', label: 'FCA-regulated firm', group: 'uk' },
  { id: 'uk_pra_regulated', label: 'PRA-regulated firm', group: 'uk' },
  {
    id: 'nydfs_covered_entity',
    label: 'Licensed under the NY Banking, Insurance or Financial Services Law (23 NYCRR 500)',
    group: 'us_nydfs',
  },
  {
    id: 'hipaa_covered_entity',
    label: 'HIPAA covered entity (health plan, clearinghouse or provider)',
    group: 'us_health',
  },
  { id: 'hipaa_business_associate', label: 'HIPAA business associate', group: 'us_health' },
  {
    id: 'circia_covered_entity',
    label: 'Critical infrastructure entity covered by CIRCIA',
    group: 'us_critical',
  },
  // International regimes (ADR-42).
  { id: 'uk_nis_oes', label: 'Operator of essential services', group: 'uk_nis' },
  {
    id: 'uk_nis_rdsp',
    label: 'Relevant digital service provider (marketplace, search engine or cloud)',
    group: 'uk_nis',
  },
  {
    id: 'ca_frfi',
    label: 'Federally regulated financial institution',
    group: 'canada',
  },
  {
    id: 'sg_mas_trm',
    label: 'Financial institution under a MAS Technology Risk Management Notice',
    group: 'singapore',
  },
  {
    id: 'au_soci_part2b',
    label: 'Responsible entity for a critical infrastructure asset (SOCI Act Part 2B)',
    group: 'australia',
  },
  {
    id: 'au_ransomware_reporting',
    label: 'Business in Australia above the ransomware-reporting turnover threshold',
    group: 'australia',
  },
];

/** A sector tag as people read it; a tag the vocabulary lacks reads as stored. */
export function sectorTagLabel(id: string): string {
  return SECTOR_TAGS.find((tag) => tag.id === id)?.label ?? id;
}

/** The jurisdictions built-in regimes test, as `entity.jurisdictions` holds them. */
export const JURISDICTIONS = [
  { id: 'EU', label: 'European Union' },
  { id: 'UK', label: 'United Kingdom' },
  { id: 'US', label: 'United States' },
  // International regimes (ADR-42).
  { id: 'AU', label: 'Australia' },
  { id: 'CA', label: 'Canada' },
  { id: 'IN', label: 'India (operates or serves users there)' },
  { id: 'SG', label: 'Singapore' },
] as const;

/** How each business-day calendar is named in the editor. */
export const CALENDAR_LABELS = {
  weekends: 'Weekends only',
  'us-federal': 'US federal holidays',
  'ie-public': 'Irish public holidays',
  'uk-ew': 'England and Wales bank holidays',
  'at-public': 'Austrian public holidays',
  'be-public': 'Belgian public holidays',
  'de-national': 'German nationwide holidays',
  'dk-public': 'Danish public holidays',
  'es-national': 'Spanish national holidays',
  'fi-public': 'Finnish public holidays',
  'fr-public': 'French public holidays',
  'it-public': 'Italian public holidays',
  'lu-public': 'Luxembourg public holidays',
  'nl-public': 'Dutch public holidays',
  'pl-public': 'Polish public holidays',
  'pt-public': 'Portuguese public holidays',
  'se-public': 'Swedish public holidays',
} as const satisfies Record<CalendarId, string>;

/**
 * The calendar an entity in each country starts with (ADR-47), keyed by ISO
 * 3166 code. Great Britain takes England and Wales: Scotland and Northern
 * Ireland differ, and an entity there picks its calendar in the profile.
 */
export const COUNTRY_CALENDARS = {
  AT: 'at-public',
  BE: 'be-public',
  DE: 'de-national',
  DK: 'dk-public',
  ES: 'es-national',
  FI: 'fi-public',
  FR: 'fr-public',
  GB: 'uk-ew',
  IE: 'ie-public',
  IT: 'it-public',
  LU: 'lu-public',
  NL: 'nl-public',
  PL: 'pl-public',
  PT: 'pt-public',
  SE: 'se-public',
  US: 'us-federal',
} as const satisfies Readonly<Record<string, CalendarId>>;

/** The calendar an entity in `country` starts with: its country's, else weekends only. */
export function calendarForCountry(country: string): CalendarId {
  return Object.hasOwn(COUNTRY_CALENDARS, country)
    ? COUNTRY_CALENDARS[country as keyof typeof COUNTRY_CALENDARS]
    : 'weekends';
}

/** ISO 3166-1 alpha-2 codes; the editor names them in the viewer's language. */
export const COUNTRY_CODES: readonly string[] = (
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ ' +
  'BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM ' +
  'DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS ' +
  'GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN ' +
  'KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ ' +
  'MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM ' +
  'PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV ' +
  'SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI ' +
  'VN VU WF WS YE YT ZA ZM ZW'
).split(' ');
