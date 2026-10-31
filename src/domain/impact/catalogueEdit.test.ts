import type { ImpactCatalogue } from '@clockwork/shared/impact';
import { describe, expect, it } from 'vitest';
import { DEMO_CATALOGUE } from '../rules/builtin';
import { applyCatalogueChange, catalogueChanges } from './catalogueEdit';

const acme = DEMO_CATALOGUE.customers.find((c) => c.id === 'acme');
const vault = DEMO_CATALOGUE.services.find((s) => s.id === 'card-vault');
if (!acme || !vault) throw new Error('demo catalogue changed');
const applied = (catalogue: ImpactCatalogue | { refusal: string }) => {
  if ('refusal' in catalogue) throw new Error(catalogue.refusal);
  return catalogue;
};

describe('applyCatalogueChange (F1.2 C3, C6)', () => {
  it('adds an item, or replaces the one with its id', () => {
    const added = applied(
      applyCatalogueChange(DEMO_CATALOGUE, {
        kind: 'customer.upsert',
        customer: { id: 'initech', name: 'Initech Ireland Ltd', country: 'IE', orgId: null },
      }),
    );
    expect(added.customers.at(-1)?.id).toBe('initech');
    const renamed = applied(
      applyCatalogueChange(DEMO_CATALOGUE, {
        kind: 'service.upsert',
        service: { ...vault, name: 'Card vault (PCI)' },
      }),
    );
    expect(renamed.services.find((s) => s.id === 'card-vault')?.name).toBe('Card vault (PCI)');
    expect(renamed.services).toHaveLength(DEMO_CATALOGUE.services.length);
    const contract = applied(
      applyCatalogueChange(DEMO_CATALOGUE, {
        kind: 'contract.upsert',
        contract: { ...DEMO_CATALOGUE.contracts[0]!, noticeHours: 12 },
      }),
    );
    expect(contract.contracts[0]?.noticeHours).toBe(12);
  });

  it('keeps a saved clause with its customer: notices tracked from it are addressed to them', () => {
    const msa = DEMO_CATALOGUE.contracts[0]!;
    expect(
      applyCatalogueChange(DEMO_CATALOGUE, {
        kind: 'contract.upsert',
        contract: { ...msa, customerId: 'liffey' },
      }),
    ).toEqual({
      refusal:
        'A clause stays with its customer. Add it as a new clause for the other customer instead.',
    });
  });

  it('removes a service or a contract', () => {
    const noVault = applied(
      applyCatalogueChange(DEMO_CATALOGUE, { kind: 'service.remove', id: 'card-vault' }),
    );
    expect(noVault.services.map((s) => s.id)).not.toContain('card-vault');
    const noMsa = applied(
      applyCatalogueChange(DEMO_CATALOGUE, { kind: 'contract.remove', id: 'acme-msa' }),
    );
    expect(noMsa.contracts.map((c) => c.id)).not.toContain('acme-msa');
  });

  it('removes a customer from every service that lists it', () => {
    const noLiffey = applied(
      applyCatalogueChange(DEMO_CATALOGUE, { kind: 'customer.remove', id: 'liffey' }),
    );
    expect(noLiffey.customers.map((c) => c.id)).not.toContain('liffey');
    expect(noLiffey.services.every((s) => !s.customerIds.includes('liffey'))).toBe(true);
  });

  it('keeps a customer while a contract names it', () => {
    expect(applyCatalogueChange(DEMO_CATALOGUE, { kind: 'customer.remove', id: 'acme' })).toEqual({
      refusal: 'Acme Ltd has 1 contract. Remove it first.',
    });
    const two = applied(
      applyCatalogueChange(DEMO_CATALOGUE, {
        kind: 'contract.upsert',
        contract: { ...DEMO_CATALOGUE.contracts[0]!, id: 'acme-dpa', reference: 'DPA §3' },
      }),
    );
    expect(applyCatalogueChange(two, { kind: 'customer.remove', id: 'acme' })).toEqual({
      refusal: 'Acme Ltd has 2 contracts. Remove them first.',
    });
  });

  it('refuses to remove what the catalogue no longer has', () => {
    for (const kind of ['service.remove', 'customer.remove', 'contract.remove'] as const) {
      expect(applyCatalogueChange(DEMO_CATALOGUE, { kind, id: 'gone' })).toEqual({
        refusal: 'Someone removed it already. Reload the page.',
      });
    }
  });
});

describe('catalogueChanges (F1.2 C9)', () => {
  it('lists what a first catalogue holds', () => {
    const changes = catalogueChanges(null, DEMO_CATALOGUE);
    expect(changes.filter((c) => c.kind === 'added')).toHaveLength(
      DEMO_CATALOGUE.services.length +
        DEMO_CATALOGUE.customers.length +
        DEMO_CATALOGUE.contracts.length,
    );
    expect(changes).toContainEqual({
      kind: 'added',
      item: 'contract',
      id: 'acme-msa',
      name: 'Acme Ltd · MSA §12.3',
    });
  });

  it('names the services, customers and contracts added, changed or removed', () => {
    const next: ImpactCatalogue = {
      ...DEMO_CATALOGUE,
      services: DEMO_CATALOGUE.services
        .filter((s) => s.id !== 'reporting')
        .map((s) => (s.id === 'card-vault' ? { ...s, criticality: 'standard' as const } : s)),
      customers: [
        ...DEMO_CATALOGUE.customers,
        { id: 'initech', name: 'Initech', country: null, orgId: null },
      ],
    };
    expect(catalogueChanges(DEMO_CATALOGUE, next)).toEqual([
      { kind: 'changed', item: 'service', id: 'card-vault', name: vault.name },
      { kind: 'removed', item: 'service', id: 'reporting', name: 'reporting' },
      { kind: 'added', item: 'customer', id: 'initech', name: 'Initech' },
    ]);
    expect(catalogueChanges(DEMO_CATALOGUE, DEMO_CATALOGUE)).toEqual([]);
  });

  it('names a contract whose customer is gone by its reference alone', () => {
    const orphan: ImpactCatalogue = { ...DEMO_CATALOGUE, customers: [] };
    expect(catalogueChanges(orphan, { ...orphan, contracts: [] })[0]).toEqual({
      kind: 'removed',
      item: 'contract',
      id: 'acme-msa',
      name: 'MSA §12.3',
    });
  });
});
