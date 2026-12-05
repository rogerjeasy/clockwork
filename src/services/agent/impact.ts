import type { ImpactAnswer, ImpactView, NextAction } from '@clockwork/shared';
import {
  DATA_CATEGORY_LABELS,
  type ImpactGap,
  type IncidentImpact,
} from '@clockwork/shared/impact';
import { AGENT_COPY } from './copy';
import { allows } from '../../domain/access/policy';
import { entityName } from './obligations';
import { namesOf, rolesAdmittedBy, type Presenter } from './present';

const MAX_NAMES = 50;
const G = AGENT_COPY.gaps;

function gapText(gap: ImpactGap, impact: IncidentImpact): string {
  const entity = entityName(impact);
  switch (gap.kind) {
    case 'no_services_recorded':
      return G.no_services_recorded;
    case 'unknown_service':
      return G.unknown_service(gap.name);
    case 'unknown_entity':
      return G.unknown_entity(gap.serviceId, gap.entityId);
    case 'customer_country_unknown':
      return G.customer_country_unknown(gap.customerKeys.length);
    case 'organization_not_in_catalogue':
      return G.organization_not_in_catalogue(gap.customerKeys.length);
    case 'organizations_unreadable':
      return G.organizations_unreadable;
    case 'regulator_missing':
      return G.regulator_missing(gap.regulator, entity(gap.entityId));
  }
}

type ImpactFacts = Omit<
  ImpactAnswer,
  'generatedAt' | 'timeZone' | 'nextAction' | 'notes' | 'incident'
>;

/** What the incident touches and whom it may oblige us to notify, as the Impact tab reads it. */
export function impactFacts(p: Presenter, view: ImpactView): ImpactFacts {
  const { impact } = view;
  const person = namesOf(view.people);
  if (!impact) {
    return {
      profile: false,
      recorded: null,
      services: [],
      customers: { total: 0, countries: 0, euMemberStates: 0, countryUnknown: 0, names: [] },
      contracts: [],
      dataCategories: [],
      entities: [],
      regulators: [],
      gaps: [],
    };
  }
  const { summary } = impact;
  return {
    profile: true,
    recorded: impact.recorded && {
      by: person(impact.recorded.by) ?? AGENT_COPY.owner.unnamed,
      at: p.time(impact.recorded.at),
    },
    services: impact.services.map((s) => ({
      name: s.name,
      critical: s.criticality === 'critical',
      data: s.dataCategories.map((c) => DATA_CATEGORY_LABELS[c].label),
    })),
    customers: {
      total: summary.customers.total,
      countries: summary.customers.countries,
      euMemberStates: summary.customers.euMemberStates,
      countryUnknown: summary.customers.countryUnknown,
      names: impact.customers.slice(0, MAX_NAMES).map((c) => c.name),
    },
    contracts: impact.customers.flatMap((customer) =>
      customer.contracts.map((contract) => ({
        customer: customer.name,
        hours: contract.noticeHours,
        trigger: contract.trigger,
        channel: contract.channel,
        reference: contract.reference,
        dueIfTriggered: p.time(contract.dueAt),
      })),
    ),
    dataCategories: impact.dataCategories.map((d) => DATA_CATEGORY_LABELS[d.category].label),
    entities: impact.entities.map((e) => e.name),
    regulators: impact.regulators.map((r) => ({ regime: r.regimeShortName, name: r.name })),
    gaps: impact.gaps.map((gap) => gapText(gap, impact)),
  };
}

/** What would make the impact complete, or what it now asks for. */
export function impactNextAction(view: ImpactView): NextAction {
  if (!view.impact) {
    return {
      action: AGENT_COPY.next.setUpProfile,
      owner: AGENT_COPY.owner.admin,
      where: AGENT_COPY.where.profile,
    };
  }
  if (view.impact.gaps.some((gap) => gap.kind === 'no_services_recorded')) {
    return {
      action: AGENT_COPY.next.recordServices,
      owner: AGENT_COPY.owner.responder,
      where: AGENT_COPY.where.impact(view.issueKey),
    };
  }
  return {
    action: AGENT_COPY.next.checkClassification,
    owner: AGENT_COPY.owner.anyOf(rolesAdmittedBy((facts) => allows('decision.record', facts))),
    where: AGENT_COPY.where.classify(view.issueKey),
  };
}
