import {
  DATA_CATEGORIES,
  isEuMemberState,
  type CatalogueCustomer,
  type CatalogueService,
  type ImpactCatalogue,
  type ImpactCustomer,
  type ImpactEntityReason,
  type ImpactGap,
  type IncidentImpact,
} from '@clockwork/shared/impact';
import type { Entity, EntityProfile, Regime } from '@clockwork/shared/rules';
import { addHours } from '@clockwork/shared/time';
import { applicability, obligationsOf } from '../evaluate';

/** The affected services as last recorded on the incident, with each name as it was then. */
export interface AffectedServicesRecord {
  readonly services: readonly { readonly id: string; readonly name: string }[];
  readonly by: string;
  readonly at: string;
}

/** The incident's Organizations field, or the fact that it could not be read. */
export type OrganizationsOnIncident =
  | {
      readonly status: 'read';
      readonly organizations: readonly { readonly id: string; readonly name: string }[];
    }
  | { readonly status: 'unavailable' };

export interface ImpactInput {
  readonly catalogue: ImpactCatalogue;
  readonly profile: EntityProfile;
  readonly regimes: readonly Regime[];
  readonly awarenessAt: string;
  readonly affected: AffectedServicesRecord | null;
  readonly organizations: OrganizationsOnIncident;
}

type MutableCustomer = Omit<ImpactCustomer, 'viaServiceIds'> & { viaServiceIds: string[] };

function affectedServices(input: ImpactInput, gaps: ImpactGap[]): CatalogueService[] {
  const byId = new Map(input.catalogue.services.map((service) => [service.id, service]));
  const known: CatalogueService[] = [];
  for (const recorded of input.affected?.services ?? []) {
    const service = byId.get(recorded.id);
    if (service) known.push(service);
    else gaps.push({ kind: 'unknown_service', serviceId: recorded.id, name: recorded.name });
  }
  return known;
}

function fromCatalogue(customer: CatalogueCustomer, input: ImpactInput): MutableCustomer {
  return {
    key: customer.id,
    name: customer.name,
    country: customer.country,
    orgId: customer.orgId,
    inCatalogue: true,
    viaServiceIds: [],
    namedOnIncident: false,
    contracts: input.catalogue.contracts
      .filter((contract) => contract.customerId === customer.id)
      .map((contract) => ({
        id: contract.id,
        noticeHours: contract.noticeHours,
        trigger: contract.trigger,
        channel: contract.channel,
        reference: contract.reference,
        dueAt: addHours(input.awarenessAt, contract.noticeHours),
      })),
  };
}

function customersOf(
  input: ImpactInput,
  services: readonly CatalogueService[],
  gaps: ImpactGap[],
): ImpactCustomer[] {
  const catalogue = new Map(input.catalogue.customers.map((customer) => [customer.id, customer]));
  const reached = new Map<string, MutableCustomer>();
  const reach = (customer: CatalogueCustomer) => {
    const entry = reached.get(customer.id) ?? fromCatalogue(customer, input);
    reached.set(customer.id, entry);
    return entry;
  };
  for (const service of services) {
    for (const customerId of service.customerIds) {
      // The catalogue schema refuses a dangling reference; skip one rather than invent it.
      const customer = catalogue.get(customerId);
      if (customer) reach(customer).viaServiceIds.push(service.id);
    }
  }
  if (input.organizations.status === 'unavailable') gaps.push({ kind: 'organizations_unreadable' });
  else {
    for (const org of input.organizations.organizations) {
      const known = input.catalogue.customers.find((customer) => customer.orgId === org.id);
      const entry = known
        ? reach(known)
        : (reached.get(`org:${org.id}`) ?? unknownOrganization(org.id, org.name));
      entry.namedOnIncident = true;
      reached.set(entry.key, entry);
    }
  }
  const customers = [...reached.values()].sort((a, b) => a.name.localeCompare(b.name, 'en'));
  const unknownCountry = customers.filter((c) => c.inCatalogue && c.country === null);
  const notInCatalogue = customers.filter((c) => !c.inCatalogue);
  if (unknownCountry.length > 0)
    gaps.push({ kind: 'customer_country_unknown', customerKeys: unknownCountry.map((c) => c.key) });
  if (notInCatalogue.length > 0)
    gaps.push({
      kind: 'organization_not_in_catalogue',
      customerKeys: notInCatalogue.map((c) => c.key),
    });
  return customers;
}

function unknownOrganization(orgId: string, name: string): MutableCustomer {
  return {
    key: `org:${orgId}`,
    name,
    country: null,
    orgId,
    inCatalogue: false,
    viaServiceIds: [],
    namedOnIncident: false,
    contracts: [],
  };
}

interface AffectedEntity {
  readonly entity: Entity;
  readonly reasons: ImpactEntityReason[];
}

function entitiesOf(
  profile: EntityProfile,
  services: readonly CatalogueService[],
  gaps: ImpactGap[],
): AffectedEntity[] {
  if (services.length === 0)
    return profile.entities.map((entity) => ({ entity, reasons: [{ kind: 'all_entities' }] }));
  const byId = new Map(profile.entities.map((entity) => [entity.id, entity]));
  const provides = new Map<string, string[]>();
  for (const service of services) {
    for (const entityId of service.entityIds) {
      if (byId.has(entityId))
        provides.set(entityId, [...(provides.get(entityId) ?? []), service.id]);
      else gaps.push({ kind: 'unknown_entity', serviceId: service.id, entityId });
    }
  }
  // A parent is affected whenever a subsidiary is; the profile refuses cycles.
  const parentOf = new Map<string, string[]>();
  const queue = [...provides.keys()];
  for (let child = queue.shift(); child !== undefined; child = queue.shift()) {
    const parentId = byId.get(child)?.parentId;
    if (parentId === undefined) continue;
    const children = parentOf.get(parentId) ?? [];
    if (children.length === 0 && !provides.has(parentId)) queue.push(parentId);
    parentOf.set(parentId, [...children, child]);
  }
  return profile.entities.flatMap((entity) => {
    const reasons: ImpactEntityReason[] = [];
    const serviceIds = provides.get(entity.id);
    const entityIds = parentOf.get(entity.id);
    if (serviceIds) reasons.push({ kind: 'provides', serviceIds });
    if (entityIds) reasons.push({ kind: 'parent_of', entityIds });
    return reasons.length > 0 ? [{ entity, reasons }] : [];
  });
}

function regulatorsOf(
  input: ImpactInput,
  entities: readonly AffectedEntity[],
  gaps: ImpactGap[],
): Pick<IncidentImpact, 'regulators' | 'upcoming'> {
  const regulators = new Map<string, IncidentImpact['regulators'][number]>();
  const upcoming = new Map<string, IncidentImpact['upcoming'][number]>();
  for (const { entity } of entities) {
    for (const regime of input.regimes) {
      const status = applicability(regime, entity, input.awarenessAt);
      if (status === 'out_of_scope') continue;
      if (status !== 'in_force') {
        const entry = upcoming.get(regime.id);
        upcoming.set(regime.id, {
          regimeId: regime.id,
          regimeShortName: regime.short_name,
          effectiveFrom: regime.effective_from,
          entityIds: [...(entry?.entityIds ?? []), entity.id],
          reason: status,
          ...(regime.pending && { pending: true }),
        });
        continue;
      }
      const keys = new Set(
        obligationsOf(regime, entity).flatMap(({ counterpart }) =>
          'regulator' in counterpart ? [counterpart.regulator] : [],
        ),
      );
      for (const key of keys) {
        const regulator = entity.regulators[key];
        if (!regulator) {
          gaps.push({
            kind: 'regulator_missing',
            entityId: entity.id,
            regimeId: regime.id,
            regulator: key,
          });
          continue;
        }
        const id = `${regime.id}|${regulator.name}`;
        regulators.set(id, {
          regimeId: regime.id,
          regimeShortName: regime.short_name,
          name: regulator.name,
          shortName: regulator.shortName,
          entityIds: [...(regulators.get(id)?.entityIds ?? []), entity.id],
        });
      }
    }
  }
  return { regulators: [...regulators.values()], upcoming: [...upcoming.values()] };
}

function summaryOf(
  services: readonly CatalogueService[],
  customers: readonly ImpactCustomer[],
): IncidentImpact['summary'] {
  const countries = new Set(customers.flatMap((c) => (c.country === null ? [] : [c.country])));
  const dueTimes = customers.flatMap((c) => c.contracts.map((contract) => contract.dueAt)).sort();
  return {
    services: {
      total: services.length,
      critical: services.filter((service) => service.criticality === 'critical').length,
    },
    customers: {
      total: customers.length,
      countries: countries.size,
      euMemberStates: [...countries].filter(isEuMemberState).length,
      countryUnknown: customers.filter((c) => c.country === null).length,
    },
    contracts: { total: dueTimes.length, firstDueAt: dueTimes[0] ?? null },
  };
}

/**
 * What an incident touches and whom it may oblige us to notify (PRODUCT.md F3):
 * from the recorded services to customers, data, entities and regulators, and
 * the customers named on the incident. Pure; anything it cannot establish is a
 * gap, never silently left out (ARCHITECTURE.md §8).
 */
export function resolveImpact(input: ImpactInput): IncidentImpact {
  const gaps: ImpactGap[] = [];
  const services = affectedServices(input, gaps);
  if (services.length === 0 && (input.affected?.services.length ?? 0) === 0)
    gaps.unshift({ kind: 'no_services_recorded' });
  const customers = customersOf(input, services, gaps);
  const entities = entitiesOf(input.profile, services, gaps);
  return {
    recorded: input.affected && { by: input.affected.by, at: input.affected.at },
    services: services.map((service) => ({
      id: service.id,
      name: service.name,
      criticality: service.criticality,
      dataCategories: service.dataCategories,
      entityIds: service.entityIds,
      customerIds: service.customerIds,
    })),
    customers,
    dataCategories: DATA_CATEGORIES.flatMap((category) => {
      const serviceIds = services
        .filter((service) => service.dataCategories.includes(category))
        .map((service) => service.id);
      return serviceIds.length > 0 ? [{ category, serviceIds }] : [];
    }),
    entities: entities.map(({ entity, reasons }) => ({
      id: entity.id,
      name: entity.name,
      reasons,
    })),
    ...regulatorsOf(input, entities, gaps),
    gaps,
    summary: summaryOf(services, customers),
  };
}
