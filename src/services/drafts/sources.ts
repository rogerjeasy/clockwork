import {
  DATA_CATEGORY_LABELS,
  isEuMemberState,
  type IncidentImpact,
} from '@clockwork/shared/impact';
import type {
  Contact,
  DraftSourcePath,
  Entity,
  EntityProfile,
  Regime,
} from '@clockwork/shared/rules';
import type { Classification } from '../../domain/classify/classification';
import type { DraftValue } from '../../domain/drafts/draft';
import { effectiveAwareness } from '../../domain/awareness/effective';
import { obligationKey, type IncidentRecords } from '../../domain/obligations/records';
import type { ObligationView } from '../../domain/obligations/view';
import type { JiraIssue } from '../../ports/jira';
import { decisionOf } from '../clocks/boardMapper';

export interface SourceInputs {
  readonly issue: JiraIssue;
  readonly profile: EntityProfile;
  readonly regimes: readonly Regime[];
  readonly records: IncidentRecords;
  readonly impact: IncidentImpact | null;
  readonly classification: Classification;
  readonly obligation: ObligationView;
}

const unique = (values: readonly string[]) => [...new Set(values)];
// The EEA beyond the EU (EEA Agreement): DORA applies across the EEA.
const EEA_ONLY: ReadonlySet<string> = new Set(['IS', 'LI', 'NO']);

/** The top of an entity's group: DORA 1.13 and 1.14 ask for the ultimate parent undertaking. */
function ultimateParent(profile: EntityProfile, entityId: string): Entity | undefined {
  const byId = new Map(profile.entities.map((e) => [e.id, e]));
  const seen = new Set<string>([entityId]);
  let parent = byId.get(byId.get(entityId)?.parentId ?? '');
  // The profile is validated acyclic; `seen` still guards against a loop.
  while (parent?.parentId !== undefined && !seen.has(parent.parentId)) {
    seen.add(parent.id);
    const next = byId.get(parent.parentId);
    if (!next) break;
    parent = next;
  }
  return parent;
}

/** A contact on one line, for a form with a single contact field. */
const contactLine = (contact: Contact) => `${contact.name}, ${contact.email}, ${contact.phone}`;

/** The entity's own facts from the profile, contacts included (F1). */
function entitySources(profile: EntityProfile, entity: Entity) {
  const parent = ultimateParent(profile, entity.id);
  const { primary, secondary } = entity.contacts ?? {};
  return new Map<DraftSourcePath, DraftValue | undefined>([
    ['entity.name', entity.name],
    ['entity.country', entity.country],
    ['entity.sectorTags', entity.sectorTags],
    ['entity.parentName', parent?.name],
    ['entity.lei', entity.lei],
    ['entity.parentLei', parent?.lei],
    ['entity.reportingCurrency', entity.reportingCurrency],
    ['entity.contact.primary', primary && contactLine(primary)],
    ['entity.contact.primary.name', primary?.name],
    ['entity.contact.primary.email', primary?.email],
    ['entity.contact.primary.phone', primary?.phone],
    ['entity.contact.secondary.name', secondary?.name],
    ['entity.contact.secondary.email', secondary?.email],
    ['entity.contact.secondary.phone', secondary?.phone],
  ]);
}

/** Who the notice is owed to, as the form names them. */
export function counterpartText(obligation: ObligationView): string {
  const { counterpart } = obligation;
  switch (counterpart.kind) {
    case 'regulator':
      return counterpart.name;
    case 'party':
      return counterpart.name;
    case 'missing_regulator':
      return counterpart.regulator;
  }
}

/** What the incident touches, as far as the obligation's legal entity goes (F2 D15). */
function impactSources(impact: IncidentImpact, entityId: string | null) {
  const services = impact.services.filter(
    (s) => entityId === null || s.entityIds.includes(entityId),
  );
  const serviceIds = new Set(services.map((s) => s.id));
  const customers = impact.customers.filter((c) =>
    c.viaServiceIds.some((id) => serviceIds.has(id)),
  );
  const countries = unique(customers.flatMap((c) => (c.country ? [c.country] : [])));
  const data = impact.dataCategories.filter((d) => d.serviceIds.some((id) => serviceIds.has(id)));
  return new Map<DraftSourcePath, DraftValue>([
    ['impact.services', services.map((s) => s.name)],
    [
      'impact.criticalServices',
      services.filter((s) => s.criticality === 'critical').map((s) => s.name),
    ],
    ['impact.customers', customers.length],
    ['impact.countries', countries],
    ['impact.memberStates', countries.filter(isEuMemberState)],
    ['impact.eeaStates', countries.filter((c) => isEuMemberState(c) || EEA_ONLY.has(c))],
    ['impact.dataCategories', data.map((d) => DATA_CATEGORY_LABELS[d.category].label)],
  ]);
}

/**
 * Everything Clockwork knows that a notice for this obligation may use (F5
 * D3). A source is absent, never guessed, when it is not known: the form then
 * says where to supply it.
 */
export function draftSourcesFor(inputs: SourceInputs): ReadonlyMap<DraftSourcePath, DraftValue> {
  const { issue, profile, obligation } = inputs;
  const sources = new Map<DraftSourcePath, DraftValue>();
  const set = (path: DraftSourcePath, value: DraftValue | null | undefined) => {
    if (value !== null && value !== undefined) sources.set(path, value);
  };
  set('incident.key', issue.key);
  set('incident.summary', issue.summary);
  // The awareness every clock runs from, a person's correction included, so the
  // notice's detection time agrees with the deadlines and the evidence.
  set('incident.awarenessAt', effectiveAwareness(issue.createdAt, inputs.records));
  set('incident.resolvedAt', issue.resolvedAt);
  set('obligation.counterpart', counterpartText(obligation));

  const entity = profile.entities.find((e) => e.id === obligation.entityId);
  if (entity) {
    for (const [path, value] of entitySources(profile, entity)) set(path, value);
  }

  const decision = decisionOf(obligation, inputs.regimes);
  set('decision.decidedAt', decision?.decidedAt);
  set('decision.outcome', decision?.outcomeLabel);
  set('decision.occurredAt', decision?.occurredAt);

  // The report this one follows, such as DORA's initial for its intermediate
  // report: its clocks count from that submission, filed or not yet.
  const follows = obligation.clocks.flatMap((c) =>
    c.anchor.event === 'submission' ? [c.anchor.of] : [],
  )[0];
  if (follows !== undefined && obligation.entityId !== null) {
    const earlier = obligationKey(obligation.entityId, obligation.regime.id, follows);
    const byTime = inputs.records.submissions.toSorted((a, b) =>
      a.submittedAt.localeCompare(b.submittedAt),
    );
    // The authority gives its reference when it receives the first report; later
    // reports quote it (DORA ITS 2025/302 field 3.1), so it is the first one recorded.
    const sameChain = `${obligation.entityId}:${obligation.regime.id}:`;
    const reference = byTime.find(
      (s) => s.obligationKey.startsWith(sameChain) && s.reference !== null,
    );
    set('submission.previous.reference', reference?.reference);
    set(
      'submission.previous.submittedAt',
      byTime.find((s) => s.obligationKey === earlier)?.submittedAt,
    );
  }

  if (inputs.impact) {
    for (const [path, value] of impactSources(inputs.impact, obligation.entityId)) set(path, value);
  }

  for (const fact of inputs.classification.facts) {
    if (fact.entityId !== null && fact.entityId !== obligation.entityId) continue;
    set(`fact.${fact.path}`, fact.value);
  }
  const assessed = inputs.classification.regimes
    .find((r) => r.regime.id === obligation.regime.id)
    ?.entities.find((e) => e.entity.id === obligation.entityId);
  if (assessed) {
    set(
      'checklist.testsMet',
      assessed.assessment.tests.filter((t) => t.status === 'met').map((t) => t.id),
    );
  }
  return sources;
}
