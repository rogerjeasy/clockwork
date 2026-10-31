import type {
  CatalogueContract,
  CatalogueCustomer,
  CatalogueService,
  ImpactCatalogue,
} from '@clockwork/shared/impact';
import { canonicalJson } from '../evidence/chain';

// Editing the impact catalogue one item at a time (F1.2 C3, C6): pure, so the
// service applies a change to whatever version is current and validates the
// result before saving it.

/** One edit: add or replace an item by its id, or remove one. */
export type CatalogueChange =
  | { readonly kind: 'service.upsert'; readonly service: CatalogueService }
  | { readonly kind: 'service.remove'; readonly id: string }
  | { readonly kind: 'customer.upsert'; readonly customer: CatalogueCustomer }
  | { readonly kind: 'customer.remove'; readonly id: string }
  | { readonly kind: 'contract.upsert'; readonly contract: CatalogueContract }
  | { readonly kind: 'contract.remove'; readonly id: string };

const GONE = 'Someone removed it already. Reload the page.';
const MOVED =
  'A clause stays with its customer. Add it as a new clause for the other customer instead.';

function upsert<T extends { readonly id: string }>(items: readonly T[], item: T): T[] {
  return items.some((existing) => existing.id === item.id)
    ? items.map((existing) => (existing.id === item.id ? item : existing))
    : [...items, item];
}

/**
 * The catalogue after one change, or why the change cannot be made. A customer
 * leaves every service that lists it, and cannot leave while a contract names
 * it: tracked notices keep the clause's id, so a clause never loses its customer.
 */
export function applyCatalogueChange(
  catalogue: ImpactCatalogue,
  change: CatalogueChange,
): ImpactCatalogue | { readonly refusal: string } {
  switch (change.kind) {
    case 'service.upsert':
      return { ...catalogue, services: upsert(catalogue.services, change.service) };
    case 'customer.upsert':
      return { ...catalogue, customers: upsert(catalogue.customers, change.customer) };
    case 'contract.upsert': {
      // Notices tracked from a clause keep its id and are addressed to its customer.
      const saved = catalogue.contracts.find((c) => c.id === change.contract.id);
      if (saved && saved.customerId !== change.contract.customerId) return { refusal: MOVED };
      return { ...catalogue, contracts: upsert(catalogue.contracts, change.contract) };
    }
    case 'service.remove':
      if (!catalogue.services.some((s) => s.id === change.id)) return { refusal: GONE };
      return { ...catalogue, services: catalogue.services.filter((s) => s.id !== change.id) };
    case 'contract.remove':
      if (!catalogue.contracts.some((c) => c.id === change.id)) return { refusal: GONE };
      return { ...catalogue, contracts: catalogue.contracts.filter((c) => c.id !== change.id) };
    case 'customer.remove': {
      const customer = catalogue.customers.find((c) => c.id === change.id);
      if (!customer) return { refusal: GONE };
      const contracts = catalogue.contracts.filter((c) => c.customerId === change.id).length;
      if (contracts > 0) {
        return {
          refusal:
            contracts === 1
              ? `${customer.name} has 1 contract. Remove it first.`
              : `${customer.name} has ${String(contracts)} contracts. Remove them first.`,
        };
      }
      return {
        ...catalogue,
        customers: catalogue.customers.filter((c) => c.id !== change.id),
        services: catalogue.services.map((service) =>
          service.customerIds.includes(change.id)
            ? { ...service, customerIds: service.customerIds.filter((id) => id !== change.id) }
            : service,
        ),
      };
    }
  }
}

/** One difference between two versions of the catalogue, named as people read it. */
export interface CatalogueItemChange {
  readonly kind: 'added' | 'changed' | 'removed';
  readonly item: 'service' | 'customer' | 'contract';
  readonly id: string;
  readonly name: string;
}

function diff<T extends { readonly id: string }>(
  item: CatalogueItemChange['item'],
  before: readonly T[],
  after: readonly T[],
  nameOf: (value: T) => string,
): CatalogueItemChange[] {
  const earlier = new Map(before.map((value) => [value.id, value]));
  const later = new Set(after.map((value) => value.id));
  const changes: CatalogueItemChange[] = [];
  for (const value of after) {
    const old = earlier.get(value.id);
    if (!old) changes.push({ kind: 'added', item, id: value.id, name: nameOf(value) });
    else if (canonicalJson(old) !== canonicalJson(value)) {
      changes.push({ kind: 'changed', item, id: value.id, name: nameOf(value) });
    }
  }
  for (const value of before) {
    if (!later.has(value.id))
      changes.push({ kind: 'removed', item, id: value.id, name: nameOf(value) });
  }
  return changes;
}

/** What changed from `before` (null for a first catalogue) to `after`: services, customers, then contracts. */
export function catalogueChanges(
  before: ImpactCatalogue | null,
  after: ImpactCatalogue,
): CatalogueItemChange[] {
  const customers = new Map(
    [...(before?.customers ?? []), ...after.customers].map((c) => [c.id, c.name]),
  );
  const contractName = (contract: CatalogueContract) => {
    const customer = customers.get(contract.customerId);
    return customer === undefined ? contract.reference : `${customer} · ${contract.reference}`;
  };
  return [
    ...diff('service', before?.services ?? [], after.services, (s) => s.name),
    ...diff('customer', before?.customers ?? [], after.customers, (c) => c.name),
    ...diff('contract', before?.contracts ?? [], after.contracts, contractName),
  ];
}
