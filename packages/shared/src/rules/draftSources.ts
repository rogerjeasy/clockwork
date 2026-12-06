import type { IncidentFactPath } from './facts';
import { INCIDENT_FACTS } from './incidentFacts';

// What a notice template may read (F5 D3): everything Clockwork knows about an
// incident, each with its type and where a person supplies it when it is
// missing. A filled value names the sources it came from.

export type DraftSourceType =
  'text' | 'datetime' | 'number' | 'boolean' | 'text_list' | 'country_list';

/** Where a person supplies a missing source: the screen that records it. */
export type SupplyAt = 'incident' | 'profile' | 'impact' | 'classify' | 'decision' | 'submission';

export interface DraftSourceDefinition {
  readonly type: DraftSourceType;
  readonly label: string;
  readonly supplyAt: SupplyAt;
}

const BASE = {
  'incident.key': { type: 'text', label: 'Incident key', supplyAt: 'incident' },
  'incident.summary': { type: 'text', label: 'Incident summary', supplyAt: 'incident' },
  'incident.awarenessAt': { type: 'datetime', label: 'Awareness', supplyAt: 'incident' },
  'incident.resolvedAt': { type: 'datetime', label: 'Resolved', supplyAt: 'incident' },
  'entity.name': { type: 'text', label: 'Legal entity', supplyAt: 'profile' },
  'entity.country': { type: 'text', label: 'Entity country', supplyAt: 'profile' },
  'entity.sectorTags': { type: 'text_list', label: 'Entity sector', supplyAt: 'profile' },
  'entity.parentName': { type: 'text', label: 'Parent undertaking', supplyAt: 'profile' },
  'entity.lei': { type: 'text', label: 'Entity LEI', supplyAt: 'profile' },
  /** The ultimate parent undertaking's LEI: DORA 1.14. */
  'entity.parentLei': { type: 'text', label: 'Parent undertaking LEI', supplyAt: 'profile' },
  'entity.reportingCurrency': { type: 'text', label: 'Reporting currency', supplyAt: 'profile' },
  /** The primary contact on one line ("Name, email, phone"), for forms with one contact field. */
  'entity.contact.primary': { type: 'text', label: 'Primary contact', supplyAt: 'profile' },
  'entity.contact.primary.name': {
    type: 'text',
    label: 'Primary contact name',
    supplyAt: 'profile',
  },
  'entity.contact.primary.email': {
    type: 'text',
    label: 'Primary contact email',
    supplyAt: 'profile',
  },
  'entity.contact.primary.phone': {
    type: 'text',
    label: 'Primary contact telephone',
    supplyAt: 'profile',
  },
  'entity.contact.secondary.name': {
    type: 'text',
    label: 'Second contact name',
    supplyAt: 'profile',
  },
  'entity.contact.secondary.email': {
    type: 'text',
    label: 'Second contact email',
    supplyAt: 'profile',
  },
  'entity.contact.secondary.phone': {
    type: 'text',
    label: 'Second contact telephone',
    supplyAt: 'profile',
  },
  'decision.decidedAt': { type: 'datetime', label: 'Decision time', supplyAt: 'decision' },
  'decision.outcome': { type: 'text', label: 'Decision', supplyAt: 'decision' },
  /** The event time a decision states, such as when a ransomware payment was made (ADR-42). */
  'decision.occurredAt': {
    type: 'datetime',
    label: 'Time stated in the decision',
    supplyAt: 'decision',
  },
  'obligation.counterpart': { type: 'text', label: 'Recipient', supplyAt: 'profile' },
  'submission.previous.reference': {
    type: 'text',
    label: 'Reference of the earlier report',
    supplyAt: 'submission',
  },
  'submission.previous.submittedAt': {
    type: 'datetime',
    label: 'Earlier report filed',
    supplyAt: 'submission',
  },
  'impact.services': { type: 'text_list', label: 'Affected services', supplyAt: 'impact' },
  'impact.criticalServices': {
    type: 'text_list',
    label: 'Affected critical services',
    supplyAt: 'impact',
  },
  'impact.customers': { type: 'number', label: 'Affected customers', supplyAt: 'impact' },
  'impact.countries': { type: 'country_list', label: 'Customer countries', supplyAt: 'impact' },
  'impact.memberStates': {
    type: 'country_list',
    label: 'EU Member States affected',
    supplyAt: 'impact',
  },
  /** EU Member States plus Iceland, Liechtenstein and Norway: DORA 2.6 asks for EEA States. */
  'impact.eeaStates': {
    type: 'country_list',
    label: 'EEA States affected',
    supplyAt: 'impact',
  },
  'impact.dataCategories': { type: 'text_list', label: 'Data in scope', supplyAt: 'impact' },
  /** The checklist tests met for the obligation's entity (F2), by test id. */
  'checklist.testsMet': { type: 'text_list', label: 'Checklist tests met', supplyAt: 'classify' },
} as const satisfies Record<string, DraftSourceDefinition>;

export type BaseDraftSource = keyof typeof BASE;
/** A checklist fact as a source, e.g. `fact.incident.downtimeHours`. */
export type FactDraftSource = `fact.${IncidentFactPath}`;
export type DraftSourcePath = BaseDraftSource | FactDraftSource;

const FACT_TYPE = {
  boolean: 'boolean',
  number: 'number',
  text: 'text',
  text_set: 'text_list',
} as const;

/** Every source a template may read, facts included. */
export const DRAFT_SOURCES: Readonly<Record<DraftSourcePath, DraftSourceDefinition>> = {
  ...BASE,
  ...(Object.fromEntries(
    Object.entries(INCIDENT_FACTS).map(([path, fact]) => [
      `fact.${path}`,
      { type: FACT_TYPE[fact.type], label: fact.label, supplyAt: 'classify' },
    ]),
  ) as Record<FactDraftSource, DraftSourceDefinition>),
};

export function isDraftSourcePath(path: string): path is DraftSourcePath {
  return Object.hasOwn(DRAFT_SOURCES, path);
}
