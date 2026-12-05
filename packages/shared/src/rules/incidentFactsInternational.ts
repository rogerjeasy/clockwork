import type { IncidentFactDefinition } from './incidentFacts';

// The incident facts the UK, Canadian, Singaporean, Indian and Australian
// checklists ask about (ADR-42). Kept apart from the EU and US facts so each
// regime family's vocabulary can be read, and merged, on its own. Labels and
// help are shown to people and kept with the evidence.

/** OSFI Technology and Cyber Security Incident Reporting Advisory (2021), "Reporting Criteria". */
const OSFI_CHARACTERISTICS = [
  {
    id: 'systemic',
    label: 'Potential consequences to other FRFIs or the Canadian financial system',
  },
  {
    id: 'payments',
    label: 'Impact to settlement, confirmations or payments, or to payment services',
  },
  {
    id: 'operations_data',
    label: 'Impact to operations, infrastructure, data or systems, including customer information',
  },
  {
    id: 'disruption',
    label: 'Disruption to business systems or operations, such as an outage or lost connectivity',
  },
  {
    id: 'critical_systems',
    label: 'Operational impact to key or critical systems, infrastructure or data',
  },
  {
    id: 'dr_activated',
    label: 'Disaster recovery activated, or a disaster declared by a third-party vendor',
  },
  {
    id: 'internal_users',
    label: 'Impact to internal users that affects external customers or operations',
  },
  {
    id: 'customers_growing',
    label: 'Growing number of customers impacted, or imminent reputational impact',
  },
  { id: 'third_party', label: 'Impact to a third party affecting the institution' },
  {
    id: 'incident_team',
    label: 'Technology or cyber incident management team or protocols activated',
  },
  {
    id: 'board_reported',
    label: 'Reported to the Board of Directors or senior or executive management',
  },
  {
    id: 'reported_elsewhere',
    label:
      'Reported to the Privacy Commissioner, another department, a regulator or law enforcement, or counsel invoked',
  },
  { id: 'insurance_claim', label: 'Cyber insurance claim initiated' },
  {
    id: 'high_severity',
    label: 'Assessed high or critical severity, or priority, severity or tier 1 or 2',
  },
  { id: 'risk_appetite', label: 'Breaches internal risk appetite or thresholds' },
] as const;

/** CERT-In Directions of 28 April 2022, Annexure I (numbered i–xx). */
const CERT_IN_TYPES = [
  { id: 'scanning', label: 'i. Targeted scanning or probing of critical networks or systems' },
  { id: 'critical_compromise', label: 'ii. Compromise of critical systems or information' },
  { id: 'unauthorised_access', label: 'iii. Unauthorised access of IT systems or data' },
  { id: 'defacement', label: 'iv. Website defacement, or intrusion and unauthorised changes' },
  {
    id: 'malicious_code',
    label: 'v. Malicious code: virus, worm, trojan, bots, spyware, ransomware, cryptominers',
  },
  { id: 'server_attack', label: 'vi. Attack on servers (database, mail, DNS) or network devices' },
  { id: 'identity_theft', label: 'vii. Identity theft, spoofing or phishing' },
  { id: 'dos', label: 'viii. Denial of service (DoS or DDoS)' },
  {
    id: 'critical_infrastructure',
    label: 'ix. Attack on critical infrastructure, SCADA, OT systems or wireless networks',
  },
  {
    id: 'application_attack',
    label: 'x. Attack on applications such as e-governance or e-commerce',
  },
  { id: 'data_breach', label: 'xi. Data breach' },
  { id: 'data_leak', label: 'xii. Data leak' },
  { id: 'iot', label: 'xiii. Attack on IoT devices and associated systems' },
  { id: 'digital_payments', label: 'xiv. Attack or incident affecting digital payment systems' },
  { id: 'malicious_apps', label: 'xv. Attack through malicious mobile apps' },
  { id: 'fake_apps', label: 'xvi. Fake mobile apps' },
  { id: 'social_media', label: 'xvii. Unauthorised access to social media accounts' },
  { id: 'cloud', label: 'xviii. Attack or suspicious activity affecting cloud computing' },
  {
    id: 'emerging_tech',
    label:
      'xix. Attack affecting big data, blockchain, virtual assets, robotics, 3D printing or drones',
  },
  {
    id: 'ai_ml',
    label: 'xx. Attack affecting artificial intelligence or machine learning systems',
  },
] as const;

export const INTERNATIONAL_INCIDENT_FACTS = {
  // UK NIS Regulations 2018, reg. 11(2) and 12(7), and the ICO's thresholds.
  'incident.usersAffected': {
    type: 'number',
    scope: 'entity',
    group: 'services',
    unit: 'count',
    label: 'Users of the service affected',
    help: 'Users affected by the disruption of the service, in particular those who rely on it for their own services (UK NIS Regulations 2018 reg. 11(2)(a), 12(7)(a)(i)).',
  },
  'incident.geographicArea': {
    type: 'text',
    scope: 'entity',
    group: 'services',
    label: 'Geographical area affected',
    help: 'How far the incident reaches (UK NIS Regulations 2018 reg. 11(2)(c), 12(7)(a)(iii)).',
    options: [
      { id: 'local', label: 'One site or locality' },
      { id: 'regional', label: 'A region' },
      { id: 'national', label: 'Nationwide' },
      { id: 'cross_border', label: 'More than one country' },
    ],
  },
  'incident.ukUserHoursLost': {
    type: 'number',
    scope: 'entity',
    group: 'availability',
    unit: 'count',
    label: 'UK user-hours without the service',
    help: 'Affected users in the UK multiplied by the hours the service was unavailable; the ICO treats more than 750 000 as substantial (ICO guide to NIS, incident reporting).',
  },
  'incident.ukUsersDataCompromised': {
    type: 'number',
    scope: 'entity',
    group: 'availability',
    unit: 'count',
    label: 'UK users whose data was compromised',
    help: 'UK users affected by a loss of integrity, authenticity or confidentiality of data; the ICO treats more than 15 000 as substantial (ICO guide to NIS, incident reporting).',
  },
  'incident.publicSafetyRisk': {
    type: 'boolean',
    scope: 'incident',
    group: 'incident',
    label: 'Risk to public safety, public security or of loss of life',
    help: 'The incident created a risk to public safety, public security or of loss of life (ICO guide to NIS, incident reporting).',
  },
  'incident.largestUserDamageGbp': {
    type: 'number',
    scope: 'entity',
    group: 'money',
    unit: 'gbp',
    label: 'Largest material damage to one UK user',
    help: 'The ICO treats material damage above GBP 850 000 to at least one UK user as substantial (ICO guide to NIS, incident reporting).',
  },

  // OSFI Technology and Cyber Security Incident Reporting Advisory (2021).
  'incident.osfiCharacteristics': {
    type: 'text_set',
    scope: 'entity',
    group: 'services',
    label: 'OSFI reportable-incident characteristics',
    help: 'A reportable incident may have any one or more of these characteristics (OSFI Technology and Cyber Security Incident Reporting Advisory, Reporting Criteria).',
    options: OSFI_CHARACTERISTICS,
  },

  // MAS Notices on Technology Risk Management (FSM-N05 and its sister notices), para. 2.
  'incident.criticalSystemFailure': {
    type: 'boolean',
    scope: 'entity',
    group: 'services',
    label: 'A critical system failed',
    help: 'A system malfunction: failure of a system whose failure significantly disrupts operations or materially impacts service to customers (MAS Notice FSM-N05 para. 2).',
  },
  'incident.criticalSecurityBreach': {
    type: 'boolean',
    scope: 'entity',
    group: 'access',
    label: 'Security breach of a critical system or of customer information',
    help: 'An IT security incident: hacking of, intrusion into or denial of service on a critical system, or a breach compromising the security, integrity or confidentiality of customer information (MAS Notice FSM-N05 para. 2).',
  },
  'incident.severeWidespreadImpact': {
    type: 'boolean',
    scope: 'entity',
    group: 'services',
    label: 'Severe and widespread impact on operations',
    help: 'MAS Notice FSM-N05 para. 2, "relevant incident".',
  },
  'incident.customerServiceMateriallyImpacted': {
    type: 'boolean',
    scope: 'entity',
    group: 'services',
    label: 'Service to customers materially impacted',
    help: 'MAS Notice FSM-N05 para. 2, "relevant incident".',
  },

  // CERT-In Directions of 28 April 2022 under s.70B(6) of the IT Act 2000.
  'incident.certInIncidentTypes': {
    type: 'text_set',
    scope: 'incident',
    group: 'incident',
    label: 'Incident types listed by CERT-In',
    help: 'The cyber incident types that must be reported to CERT-In (CERT-In Directions of 28 April 2022, Annexure I). Leave empty when none applies.',
    options: CERT_IN_TYPES,
  },

  // Security of Critical Infrastructure Act 2018 (Cth) Part 2B, Cyber Security Act 2024 (Cth) Part 3.
  'incident.essentialServicesMateriallyDisrupted': {
    type: 'boolean',
    scope: 'entity',
    group: 'availability',
    label: 'Essential goods or services materially disrupted',
    help: 'The asset is used to provide essential goods or services and the incident materially disrupted their availability: a significant impact on availability (SOCI Act 2018 s.30BEA, s.30BC).',
  },
  'incident.assetRelevantImpact': {
    type: 'text_set',
    scope: 'entity',
    group: 'availability',
    label: 'Impact on a critical infrastructure asset, actual or likely',
    help: 'Direct or indirect impact the incident has had, is having or is likely to have on the asset (SOCI Act 2018 s.8G(2), s.30BD). Leave empty when there is none.',
    options: [
      { id: 'availability', label: 'Availability of the asset' },
      { id: 'integrity', label: 'Integrity of the asset' },
      { id: 'reliability', label: 'Reliability of the asset' },
      { id: 'confidentiality', label: 'Confidentiality of information about or in the asset' },
    ],
  },
  'incident.ransomwarePayment': {
    type: 'text',
    scope: 'entity',
    group: 'money',
    label: 'Ransomware payment',
    help: 'Whether this entity, or another entity on its behalf, paid or gave a benefit to an extorting entity in response to a demand related to the incident (Cyber Security Act 2024 s.26(1)).',
    options: [
      { id: 'no_demand', label: 'No extortion demand' },
      { id: 'not_paid', label: 'Demand made, not paid' },
      { id: 'paid', label: 'Paid by this entity' },
      { id: 'paid_on_behalf', label: 'Paid by another entity on its behalf' },
    ],
  },
} as const satisfies Record<`incident.${string}`, IncidentFactDefinition>;
