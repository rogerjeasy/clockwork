import type {
  CatalogueContract,
  CatalogueCustomer,
  CatalogueService,
  Criticality,
  DataCategory,
  ImpactCatalogue,
} from '@clockwork/shared/impact';
import { uniqueSlug } from '@clockwork/shared/rules';

// The catalogue page's pure parts (F1.2): each item edited as a draft, then
// turned into the item the server applies as one change.

export type Problems<F extends string> = Partial<Record<F, 'required' | 'invalid'>>;

export interface ServiceDraft {
  readonly id: string | null;
  readonly name: string;
  readonly criticality: Criticality | '';
  readonly dataCategories: readonly DataCategory[];
  readonly entityIds: readonly string[];
  readonly customerIds: readonly string[];
  readonly description: string;
}

export function serviceDraft(service: CatalogueService | null): ServiceDraft {
  return {
    id: service?.id ?? null,
    name: service?.name ?? '',
    criticality: service?.criticality ?? '',
    dataCategories: service?.dataCategories ?? [],
    entityIds: service?.entityIds ?? [],
    customerIds: service?.customerIds ?? [],
    description: service?.description ?? '',
  };
}

export function serviceProblems(draft: ServiceDraft): Problems<'name' | 'criticality'> {
  return {
    ...(draft.name.trim() === '' && { name: 'required' as const }),
    ...(draft.criticality === '' && { criticality: 'required' as const }),
  };
}

/** The service a draft describes; a new one takes an id from its name (C5). */
export function serviceFrom(draft: ServiceDraft, catalogue: ImpactCatalogue): CatalogueService {
  const description = draft.description.trim();
  return {
    id:
      draft.id ??
      uniqueSlug(
        draft.name,
        catalogue.services.map((s) => s.id),
        'service',
      ),
    name: draft.name.trim(),
    criticality: draft.criticality === '' ? 'standard' : draft.criticality,
    dataCategories: [...draft.dataCategories],
    entityIds: [...draft.entityIds],
    customerIds: [...draft.customerIds],
    ...(description !== '' && { description }),
  };
}

export interface CustomerDraft {
  readonly id: string | null;
  readonly name: string;
  readonly country: string;
  readonly orgId: string;
}

export function customerDraft(customer: CatalogueCustomer | null): CustomerDraft {
  return {
    id: customer?.id ?? null,
    name: customer?.name ?? '',
    country: customer?.country ?? '',
    orgId: customer?.orgId ?? '',
  };
}

export function customerProblems(draft: CustomerDraft): Problems<'name'> {
  return draft.name.trim() === '' ? { name: 'required' } : {};
}

export function customerFrom(draft: CustomerDraft, catalogue: ImpactCatalogue): CatalogueCustomer {
  return {
    id:
      draft.id ??
      uniqueSlug(
        draft.name,
        catalogue.customers.map((c) => c.id),
        'customer',
      ),
    name: draft.name.trim(),
    country: draft.country === '' ? null : draft.country,
    orgId: draft.orgId === '' ? null : draft.orgId,
  };
}

export interface ContractDraft {
  readonly id: string | null;
  readonly customerId: string;
  readonly reference: string;
  readonly notice: string;
  readonly trigger: string;
  readonly channel: string;
}

export function contractDraft(contract: CatalogueContract | null): ContractDraft {
  return {
    id: contract?.id ?? null,
    customerId: contract?.customerId ?? '',
    reference: contract?.reference ?? '',
    notice: contract ? String(contract.noticeHours) : '',
    trigger: contract?.trigger ?? '',
    channel: contract?.channel ?? '',
  };
}

type ContractField = 'customerId' | 'reference' | 'notice' | 'trigger' | 'channel';

export function contractProblems(draft: ContractDraft): Problems<ContractField> {
  const problems: Problems<ContractField> = {};
  if (draft.customerId === '') problems.customerId = 'required';
  if (draft.reference.trim() === '') problems.reference = 'required';
  const notice = draft.notice.trim();
  if (notice === '') problems.notice = 'required';
  else if (!/^\d+$/.test(notice) || Number(notice) < 1) problems.notice = 'invalid';
  if (draft.trigger.trim() === '') problems.trigger = 'required';
  if (draft.channel.trim() === '') problems.channel = 'required';
  return problems;
}

/** The contract a draft describes; a new one takes an id from its customer and clause (C5). */
export function contractFrom(draft: ContractDraft, catalogue: ImpactCatalogue): CatalogueContract {
  const reference = draft.reference.trim();
  return {
    id:
      draft.id ??
      uniqueSlug(
        `${draft.customerId} ${reference}`,
        catalogue.contracts.map((c) => c.id),
        'contract',
      ),
    customerId: draft.customerId,
    noticeHours: Number(draft.notice.trim()),
    trigger: draft.trigger.trim(),
    channel: draft.channel.trim(),
    reference,
  };
}

/** A contract as people name it: its customer and clause. */
export function contractName(catalogue: ImpactCatalogue, contract: CatalogueContract): string {
  const customer = catalogue.customers.find((c) => c.id === contract.customerId);
  return customer ? `${customer.name} · ${contract.reference}` : contract.reference;
}

/** How many services list a customer: it leaves them all when removed (C6). */
export function servicesListing(catalogue: ImpactCatalogue, customerId: string): number {
  return catalogue.services.filter((s) => s.customerIds.includes(customerId)).length;
}
