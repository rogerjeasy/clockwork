import type { IncidentFactPath } from '@clockwork/shared/rules';
import type { FactValue } from '../classify/facts';

// The drill catalogue (F10): the tabletop scenarios of PRODUCT.md §6, journeys
// A to C. A scenario is what the team knows when the drill starts: the incident
// as it would be declared, the facts already established, and the services it
// touches. Everything after that, the team works out in the incident, as for real.

/** An incident fact the scenario establishes at the start, entered as evidence. */
export interface ScenarioFact {
  readonly path: IncidentFactPath;
  readonly value: FactValue;
}

export interface DrillScenario {
  readonly id: string;
  readonly title: string;
  /** One line for the picker. */
  readonly brief: string;
  /** The incident's summary, after the DRILL prefix. */
  readonly summary: string;
  /** What the description tells the team, paragraph by paragraph. */
  readonly story: readonly string[];
  /** Developments the facilitator can announce while the drill runs. */
  readonly injects: readonly string[];
  /** Incident facts known at the start; only incident-wide facts, so any profile takes them. */
  readonly facts: readonly ScenarioFact[];
  /** Services the incident touches, by catalogue id; recorded only when the catalogue has them. */
  readonly services: readonly string[];
}

export const DRILL_SCENARIOS: readonly DrillScenario[] = [
  {
    id: 'dora-payments-outage',
    title: 'DORA payments outage',
    brief: 'Card authorisation fails across the EU; DORA, NIS2 and contract clocks start.',
    summary: 'Card authorisation failures, EU',
    story: [
      'At the start of the drill, merchants across the EU report declined card payments. The auth-gateway service returns errors for most authorisation requests, and card-vault tokenisation is timing out.',
      'No sign of an attack so far: the operations team suspects a faulty configuration change. Client complaints are growing and a payments news site has asked for comment.',
    ],
    injects: [
      'About one virtual hour in: about 14 EU merchants in 5 member states confirm failed transactions; the share of daily transactions affected passes 25 %.',
      'Two virtual hours in: the outage is still unresolved; card data was never exposed.',
      'Later: service restored; root cause a configuration change outside the change process.',
    ],
    facts: [
      { path: 'incident.unauthorisedAccess', value: 'none' },
      { path: 'incident.maliciousIntent', value: 'none' },
      { path: 'incident.dataImpact', value: ['availability'] },
      { path: 'incident.personalDataAffected', value: false },
    ],
    services: ['auth-gateway', 'card-vault'],
  },
  {
    id: 'ransomware-hospital',
    title: 'Ransomware at a hospital group (US and EU)',
    brief: 'Clinical systems encrypted and patient data taken; HIPAA, GDPR and extortion clocks.',
    summary: 'Ransomware encrypts clinical systems, US and EU clinics',
    story: [
      'At the start of the drill, clinicians at the US hospitals and the EU clinic cannot open patient records. A ransom note on the file servers claims the attackers copied patient data before encrypting it.',
      'Security has confirmed the intrusion: an attacker used stolen VPN credentials. Patient records, including health data, sit on the encrypted servers and were not themselves encrypted at rest.',
    ],
    injects: [
      'About two virtual hours in: forensics confirms data left the network; roughly 12,000 patients are affected, more than 500 of them in one US state.',
      'Later: the board considers paying the ransom; a payment would start its own clocks.',
      'Later: law enforcement asks for a delay in notifying individuals.',
    ],
    facts: [
      { path: 'incident.unauthorisedAccess', value: 'confirmed' },
      { path: 'incident.maliciousIntent', value: 'confirmed' },
      { path: 'incident.dataImpact', value: ['availability', 'confidentiality', 'integrity'] },
      { path: 'incident.personalDataAffected', value: true },
      { path: 'incident.specialCategoryData', value: true },
      { path: 'incident.dataEncrypted', value: false },
    ],
    services: [],
  },
  {
    id: 'sec-materiality',
    title: 'SEC materiality at a US-listed company',
    brief: 'Customer data exfiltrated; no clock until the materiality determination.',
    summary: 'Customer data exfiltrated from the production database',
    story: [
      'At the start of the drill, the security team finds a large export of customer records from the production database to an unknown host. The attacker used a compromised service account.',
      'The listed parent must decide whether the incident is material. There is no fixed clock until it does; then Form 8-K Item 1.05 is due within four business days.',
    ],
    injects: [
      'About one virtual day in: the export holds about 250,000 customer records; two large customers threaten to leave.',
      'Later: the disclosure committee meets to determine materiality.',
      'Later: new facts emerge after the filing, so an amendment may be needed.',
    ],
    facts: [
      { path: 'incident.unauthorisedAccess', value: 'confirmed' },
      { path: 'incident.maliciousIntent', value: 'confirmed' },
      { path: 'incident.dataImpact', value: ['confidentiality'] },
      { path: 'incident.personalDataAffected', value: true },
      { path: 'incident.dataEncrypted', value: false },
    ],
    services: ['merchant-portal'],
  },
];

/** A scenario by id; undefined for one this version does not ship. */
export function drillScenario(id: string): DrillScenario | undefined {
  return DRILL_SCENARIOS.find((scenario) => scenario.id === id);
}

/** A scenario's title, or its id when this version no longer ships it. */
export function drillScenarioTitle(id: string): string {
  return drillScenario(id)?.title ?? id;
}

/** The Jira label every drill incident carries, so people and JQL can tell drills apart. */
export const DRILL_LABEL = 'clockwork-drill';

/**
 * The issue property stamped on a drill's incident as Jira creates it,
 * `{ drillId }`: until its `drill_started` is recorded, it is what tells the
 * incident apart from a real one (ADR-39).
 */
export const DRILL_PROPERTY = 'clockwork.drill';

/** The Jira incident a drill creates: its summary and plain-text description. */
export function drillIncident(
  scenario: DrillScenario,
  compression: number,
): { readonly summary: string; readonly description: string } {
  return {
    summary: `DRILL · ${scenario.summary}`,
    description: [
      `DRILL: this is a Clockwork tabletop exercise (${scenario.title}). Nothing here is owed to a regulator or customer, and nothing is sent.`,
      `Its clocks run ${String(compression)}× faster than real time, so a four-hour deadline passes in ${fourHoursAt(compression)}. Run it as a real incident in the Clockwork panel: classify, draft, approve and record the notices.`,
      ...scenario.story,
      'Developments the facilitator may announce:',
      ...scenario.injects.map((inject) => `• ${inject}`),
    ].join('\n\n'),
  };
}

/** Four virtual hours in real time, in words. */
function fourHoursAt(compression: number): string {
  const seconds = Math.round((4 * 3600) / compression);
  return seconds % 60 === 0 ? `${String(seconds / 60)} min` : `${String(seconds)} s`;
}
