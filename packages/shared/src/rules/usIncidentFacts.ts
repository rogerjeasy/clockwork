import type { IncidentFactDefinition } from './incidentFacts';

// The facts the US regimes' checklists ask about (ADR-41): NYDFS 23 NYCRR
// 500.1(g) and 500.17(c), and the HIPAA Breach Notification Rule (45 CFR
// 164.402–164.408). Kept apart from the EU facts so each family reads whole.

export const US_INCIDENT_FACTS = {
  // NYDFS: a cybersecurity event is a cybersecurity incident when any one holds (500.1(g)).
  'incident.otherBodyNoticeRequired': {
    type: 'boolean',
    scope: 'entity',
    group: 'incident',
    label: 'Notice to another government or supervisory body required',
    help: 'The event impacts this entity and requires it to notify a government body, self-regulatory agency or other supervisory body (23 NYCRR 500.1(g)(1)).',
  },
  'incident.materialOperationalHarmLikely': {
    type: 'boolean',
    scope: 'entity',
    group: 'services',
    label: 'Material harm to normal operations reasonably likely',
    help: 'A reasonable likelihood of materially harming any material part of the normal operations of this entity (23 NYCRR 500.1(g)(2)).',
  },
  'incident.ransomwareDeployed': {
    type: 'boolean',
    scope: 'entity',
    group: 'access',
    label: 'Ransomware deployed in a material part of systems',
    help: "Ransomware was deployed within a material part of this entity's information systems (23 NYCRR 500.1(g)(3)).",
  },
  'incident.extortionPaymentMade': {
    type: 'boolean',
    scope: 'entity',
    group: 'money',
    label: 'Extortion payment made',
    help: 'This entity made an extortion (ransom) payment in connection with a cybersecurity event, whatever its impact. Notice is due within 24 hours of the payment (23 NYCRR 500.17(c)).',
  },

  // HIPAA: a breach of unsecured protected health information (45 CFR 164.402).
  'incident.phiAffected': {
    type: 'boolean',
    scope: 'incident',
    group: 'data',
    label: 'Protected health information acquired, accessed, used or disclosed',
    help: 'In a manner the Privacy Rule does not permit. Presumed a breach unless a risk assessment shows a low probability of compromise (45 CFR 164.402).',
  },
  'incident.phiSecured': {
    type: 'boolean',
    scope: 'incident',
    group: 'data',
    label: 'PHI unusable, unreadable or indecipherable',
    help: "Rendered so by a technology or method in the Secretary's guidance, such as encryption whose key was not compromised; secured PHI is not unsecured PHI (45 CFR 164.402).",
  },
  'incident.hipaaExceptionApplies': {
    type: 'boolean',
    scope: 'incident',
    group: 'data',
    label: 'A breach exception applies',
    help: 'Good-faith unintentional access by a workforce member, inadvertent disclosure between authorised people, or a recipient who could not reasonably have retained it (45 CFR 164.402, breach (1)(i)–(iii)).',
  },
  'incident.phiLowProbabilityOfCompromise': {
    type: 'boolean',
    scope: 'incident',
    group: 'data',
    label: 'Risk assessment shows a low probability of compromise',
    help: 'A documented assessment of at least the four factors: the PHI involved, who received it, whether it was actually acquired or viewed, and how far the risk was mitigated (45 CFR 164.402, breach (2)).',
  },
  'incident.residentsOfOneStateMax': {
    type: 'number',
    scope: 'incident',
    group: 'data',
    unit: 'count',
    label: 'Most residents of any one State affected',
    help: 'Media notice is required for more than 500 residents of a State or jurisdiction (45 CFR 164.406(a)).',
  },
} as const satisfies Record<`incident.${string}`, IncidentFactDefinition>;
