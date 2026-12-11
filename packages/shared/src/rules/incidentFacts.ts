// The incident facts the classification checklists ask about (F2 design §7,
// D15). Each says what it is, where the law asks for it, and whether it is
// about the incident as a whole or about one legal entity. Labels and help
// are shown to people and kept with the evidence, so they live here, beside
// the rules that use them, rather than in a surface's copy.

import { US_INCIDENT_FACTS } from './usIncidentFacts';
import { INTERNATIONAL_INCIDENT_FACTS } from './incidentFactsInternational';

export type FactScope = 'incident' | 'entity';
export type FactGroup =
  'incident' | 'services' | 'data' | 'access' | 'money' | 'availability' | 'investors';

export interface FactOption {
  readonly id: string;
  readonly label: string;
  /**
   * A choice that says "not established yet", such as "Suspected". A test
   * that does not name it stays open on it rather than not met (fail closed).
   */
  readonly uncertain?: boolean;
}

export interface IncidentFactDefinition {
  readonly type: 'boolean' | 'number' | 'text' | 'text_set';
  readonly scope: FactScope;
  readonly group: FactGroup;
  readonly label: string;
  /** What it means and where the law asks for it. */
  readonly help: string;
  readonly unit?: 'hours' | 'minutes' | 'percent' | 'count' | 'eur' | 'usd' | 'gbp';
  readonly options?: readonly FactOption[];
  /** A short text a person writes instead of a choice (ADR-54); only for `text` facts. */
  readonly freeText?: true;
}

const DATA_PROPERTIES = [
  { id: 'availability', label: 'Availability' },
  { id: 'authenticity', label: 'Authenticity' },
  { id: 'integrity', label: 'Integrity' },
  { id: 'confidentiality', label: 'Confidentiality' },
] as const;

export const INCIDENT_FACTS = {
  // The incident as a whole.
  'incident.durationHours': {
    type: 'number',
    scope: 'incident',
    group: 'incident',
    unit: 'hours',
    label: 'Duration',
    help: 'From when the incident occurred until it is resolved; estimate if not known (DORA RTS 2024/1772 Art. 3(1)).',
  },
  'incident.apparentRootCause': {
    type: 'text',
    freeText: true,
    scope: 'incident',
    group: 'incident',
    label: 'Apparent root cause',
    help: 'The specific apparent root cause in a few words, or the key of the problem record that tracks it. Incidents given the same entry are assessed together as recurring (DORA RTS 2024/1772 Art. 8(2)).',
  },
  'incident.unauthorisedAccess': {
    type: 'text',
    scope: 'incident',
    group: 'access',
    label: 'Successful unauthorised access to systems',
    help: 'Someone gained access to network and information systems without authorisation (DORA RTS Art. 6(c), 9(5)(b); NIS2 IR 2024/2690 Art. 3(1)(e)). Whether it was malicious is asked separately.',
    options: [
      { id: 'none', label: 'No' },
      { id: 'suspected', label: 'Suspected, not established', uncertain: true },
      { id: 'confirmed', label: 'Yes, established' },
    ],
  },
  'incident.maliciousIntent': {
    type: 'text',
    scope: 'incident',
    group: 'access',
    label: 'The access was malicious',
    help: 'DORA counts access that is malicious (RTS Art. 6(c), 9(5)(b)); NIS2 counts access that is suspectedly malicious (IR 2024/2690 Art. 3(1)(e)).',
    options: [
      { id: 'none', label: 'No' },
      { id: 'suspected', label: 'Suspected', uncertain: true },
      { id: 'confirmed', label: 'Confirmed' },
    ],
  },
  'incident.dataImpact': {
    type: 'text_set',
    scope: 'incident',
    group: 'data',
    label: 'Data affected',
    help: 'Which properties of data the incident affected (DORA RTS Art. 5; NIS2 IR 2024/2690 Art. 10(c), (d)).',
    options: DATA_PROPERTIES,
  },
  'incident.personalDataAffected': {
    type: 'boolean',
    scope: 'incident',
    group: 'data',
    label: 'Personal data affected',
    help: 'A breach of personal data (GDPR Art. 4(12), 33(1)).',
  },
  'incident.specialCategoryData': {
    type: 'boolean',
    scope: 'incident',
    group: 'data',
    label: 'Special category or health data',
    help: 'Damage should then be considered likely to occur (EDPB Guidelines 9/2022 para 102; GDPR Art. 9).',
  },
  'incident.dataEncrypted': {
    type: 'boolean',
    scope: 'incident',
    group: 'data',
    label: 'Data unintelligible to others',
    help: 'Encrypted or otherwise unintelligible to anyone not authorised; pseudonymisation alone is not enough (GDPR Art. 34(3)(a); EDPB 9/2022 paras 111–112).',
  },
  'incident.individualsAffected': {
    type: 'number',
    scope: 'incident',
    group: 'data',
    unit: 'count',
    label: 'Individuals affected',
    help: 'A breach can have a severe impact on even one individual (EDPB 9/2022 para 118). HIPAA asks HHS to be told with the individuals when 500 or more are affected (45 CFR 164.408(b)).',
  },
  'incident.vulnerableIndividuals': {
    type: 'boolean',
    scope: 'incident',
    group: 'data',
    label: 'Children or other vulnerable people',
    help: 'Special characteristics of the individuals affected (EDPB 9/2022 para 116).',
  },
  'incident.deathCaused': {
    type: 'boolean',
    scope: 'incident',
    group: 'incident',
    label: 'Death of a person',
    help: 'Caused or capable of causing the death of a natural person (NIS2 IR 2024/2690 Art. 3(1)(c)).',
  },
  'incident.healthDamage': {
    type: 'boolean',
    scope: 'incident',
    group: 'incident',
    label: 'Considerable damage to health',
    help: "Caused or capable of causing considerable damage to a natural person's health (NIS2 IR 2024/2690 Art. 3(1)(d)).",
  },

  // About one legal entity.
  'incident.criticalServicesAffected': {
    type: 'boolean',
    scope: 'entity',
    group: 'services',
    label: 'Critical or important functions affected',
    help: 'ICT services or systems supporting critical or important functions of this entity are affected (DORA RTS Art. 6(a); DORA Art. 3(22)).',
  },
  'incident.supervisedServicesAffected': {
    type: 'boolean',
    scope: 'entity',
    group: 'services',
    label: 'Authorised or supervised services affected',
    help: 'Financial services that require authorisation or registration, or are supervised, are affected (DORA RTS Art. 6(b)).',
  },
  'incident.clientsAffected': {
    type: 'number',
    scope: 'entity',
    group: 'services',
    unit: 'count',
    label: 'Clients affected',
    help: 'Clients unable to use the service or adversely impacted (DORA RTS Art. 1(1)); material above 100 000 (Art. 9(1)(b)).',
  },
  'incident.clientsAffectedPercent': {
    type: 'number',
    scope: 'entity',
    group: 'services',
    unit: 'percent',
    label: 'Share of clients of the service affected',
    help: 'Material above 10 % of all clients using the affected service (DORA RTS Art. 9(1)(a)).',
  },
  'incident.counterpartiesAffectedPercent': {
    type: 'number',
    scope: 'entity',
    group: 'services',
    unit: 'percent',
    label: 'Share of financial counterparts affected',
    help: 'Material above 30 % of the financial counterparts of the affected service (DORA RTS Art. 9(1)(c)).',
  },
  'incident.transactionsAffectedPercent': {
    type: 'number',
    scope: 'entity',
    group: 'services',
    unit: 'percent',
    label: 'Share of daily transactions affected',
    help: 'Material above 10 % of the daily average number of transactions of the affected service (DORA RTS Art. 9(1)(d)).',
  },
  'incident.transactionValueAffectedPercent': {
    type: 'number',
    scope: 'entity',
    group: 'services',
    unit: 'percent',
    label: 'Share of daily transaction value affected',
    help: 'Material above 10 % of the daily average value of transactions of the affected service (DORA RTS Art. 9(1)(e)).',
  },
  'incident.relevantClientsAffected': {
    type: 'boolean',
    scope: 'entity',
    group: 'services',
    label: 'Relevant clients or counterparts affected',
    help: 'Clients or counterparts whose impact affects business objectives or market efficiency (DORA RTS Art. 1(3), 9(1)(f)).',
  },
  'incident.memberStatesAffected': {
    type: 'number',
    scope: 'entity',
    group: 'services',
    unit: 'count',
    label: 'EU Member States affected',
    help: 'Impact on clients, branches or market infrastructures in Member States; material in two or more (DORA RTS Art. 4, 9(4)).',
  },
  'incident.downtimeHours': {
    type: 'number',
    scope: 'entity',
    group: 'services',
    unit: 'hours',
    label: 'Service downtime',
    help: 'From when the service is fully or partially unavailable until it is restored; material above 2 hours for services supporting critical or important functions (DORA RTS Art. 3(2), 9(3)(b)).',
  },
  'incident.reputationalImpact': {
    type: 'text_set',
    scope: 'entity',
    group: 'money',
    label: 'Reputational impact',
    help: 'Any one is material (DORA RTS Art. 2(1), 9(2)).',
    options: [
      { id: 'media', label: 'Reflected in the media' },
      { id: 'complaints', label: 'Repeated complaints from clients or counterparts' },
      { id: 'regulatory_requirements', label: 'Regulatory requirements likely not met' },
      { id: 'client_loss', label: 'Likely loss of clients, with material impact' },
    ],
  },
  'incident.dataImpactAdverse': {
    type: 'boolean',
    scope: 'entity',
    group: 'data',
    label: 'Data impact harms business objectives',
    help: "The impact on data has or will have an adverse impact on this entity's business objectives or its ability to meet regulatory requirements (DORA RTS Art. 9(5)(a)).",
  },
  'incident.economicImpactEur': {
    type: 'number',
    scope: 'entity',
    group: 'money',
    unit: 'eur',
    label: 'Costs and losses',
    help: 'Direct and indirect costs and losses, without financial recoveries; material above EUR 100 000 (DORA RTS Art. 7, 9(6)).',
  },
  'incident.directFinancialLossEur': {
    type: 'number',
    scope: 'entity',
    group: 'money',
    unit: 'eur',
    label: 'Direct financial loss',
    help: 'Significant above EUR 500 000 or 5 % of last year’s turnover, whichever is lower; administrative fines are not counted (NIS2 IR 2024/2690 Art. 3(1)(a), recital 36).',
  },
  'incident.directFinancialLossPercentOfTurnover': {
    type: 'number',
    scope: 'entity',
    group: 'money',
    unit: 'percent',
    label: 'Direct financial loss, share of turnover',
    help: 'Direct financial loss as a share of last financial year’s turnover (NIS2 IR 2024/2690 Art. 3(1)(a)).',
  },
  'incident.tradeSecretsExfiltrated': {
    type: 'boolean',
    scope: 'entity',
    group: 'access',
    label: 'Trade secrets exfiltrated',
    help: 'Caused or capable of causing the exfiltration of trade secrets (NIS2 IR 2024/2690 Art. 3(1)(b)).',
  },
  'incident.severeDisruptionCapable': {
    type: 'boolean',
    scope: 'entity',
    group: 'access',
    label: 'Access capable of severe disruption',
    help: 'The unauthorised access is capable of causing severe operational disruption (NIS2 IR 2024/2690 Art. 3(1)(e)).',
  },
  'incident.serviceUnavailableMinutes': {
    type: 'number',
    scope: 'entity',
    group: 'availability',
    unit: 'minutes',
    label: 'Service completely unavailable',
    help: 'Significant above 30 minutes for a managed (security) service (NIS2 IR 2024/2690 Art. 10(a)).',
  },
  'incident.usersLimitedPercent': {
    type: 'number',
    scope: 'entity',
    group: 'availability',
    unit: 'percent',
    label: 'Share of EU users with limited service',
    help: 'Limited availability for more than 5 % of the service’s EU users, or more than 1 million, whichever is smaller (NIS2 IR 2024/2690 Art. 10(b)).',
  },
  'incident.usersLimited': {
    type: 'number',
    scope: 'entity',
    group: 'availability',
    unit: 'count',
    label: 'EU users with limited service',
    help: 'Users include customers with a contract and people associated with business customers (NIS2 IR 2024/2690 Art. 3(3), 10(b)).',
  },
  'incident.limitedAvailabilityHours': {
    type: 'number',
    scope: 'entity',
    group: 'availability',
    unit: 'hours',
    label: 'Duration of limited availability',
    help: 'Significant when the limited availability lasts more than one hour (NIS2 IR 2024/2690 Art. 10(b)).',
  },
  'incident.maliciousDataCompromise': {
    type: 'boolean',
    scope: 'entity',
    group: 'availability',
    label: 'Data compromised by suspected malicious action',
    help: 'Integrity, confidentiality or authenticity of data of the service compromised as a result of a suspectedly malicious action (NIS2 IR 2024/2690 Art. 10(c)).',
  },
  'incident.dataCompromisedUsersPercent': {
    type: 'number',
    scope: 'entity',
    group: 'availability',
    unit: 'percent',
    label: 'Share of EU users whose data was compromised',
    help: 'More than 5 % of the service’s EU users, or more than 1 million, whichever is smaller (NIS2 IR 2024/2690 Art. 10(d)).',
  },
  'incident.dataCompromisedUsers': {
    type: 'number',
    scope: 'entity',
    group: 'availability',
    unit: 'count',
    label: 'EU users whose data was compromised',
    help: 'NIS2 IR 2024/2690 Art. 10(d).',
  },
  'incident.severeOperationalDisruption': {
    type: 'boolean',
    scope: 'entity',
    group: 'services',
    label: 'Severe operational disruption or financial loss',
    help: 'Caused or capable of causing severe operational disruption of the services, or financial loss, for this entity (NIS2 Art. 23(3)(a)).',
  },
  'incident.considerableDamageToOthers': {
    type: 'boolean',
    scope: 'entity',
    group: 'services',
    label: 'Considerable damage to others',
    help: 'Affected or capable of affecting other people by causing considerable material or non-material damage (NIS2 Art. 23(3)(b)).',
  },
  'incident.investorImpactUsd': {
    type: 'number',
    scope: 'entity',
    group: 'investors',
    unit: 'usd',
    label: 'Quantitative impact',
    help: 'Financial impact a reasonable investor would weigh (SEC Release 33-11216, p. 80); materiality is not a mechanical exercise (n. 121, p. 29).',
  },
  'incident.reputationHarm': {
    type: 'boolean',
    scope: 'entity',
    group: 'investors',
    label: 'Harm to reputation',
    help: 'Harm to reputation may be a material impact (SEC Release 33-11216, pp. 29–30).',
  },
  'incident.customerVendorHarm': {
    type: 'boolean',
    scope: 'entity',
    group: 'investors',
    label: 'Harm to customer or vendor relationships',
    help: 'Harm to customer or vendor relationships may be a material impact (SEC Release 33-11216, pp. 29–30).',
  },
  'incident.competitivenessHarm': {
    type: 'boolean',
    scope: 'entity',
    group: 'investors',
    label: 'Harm to competitiveness',
    help: 'Harm to competitiveness may be a material impact (SEC Release 33-11216, pp. 29–30).',
  },
  'incident.litigationOrInvestigationLikely': {
    type: 'boolean',
    scope: 'entity',
    group: 'investors',
    label: 'Litigation or regulatory action likely',
    help: 'The possibility of litigation or regulatory investigations or actions, in the US or elsewhere (SEC Release 33-11216, p. 30).',
  },
  ...US_INCIDENT_FACTS,
  ...INTERNATIONAL_INCIDENT_FACTS,
} as const satisfies Record<`incident.${string}`, IncidentFactDefinition>;
