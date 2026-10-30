import { describe, expect, it } from 'vitest';
import { parseImpactCatalogue, type ImpactCatalogueInput } from './catalogue';

function catalogue(): ImpactCatalogueInput {
  return {
    schemaVersion: 1,
    services: [
      {
        id: 'auth-gateway',
        name: 'auth-gateway',
        criticality: 'critical',
        dataCategories: ['cardholder', 'personal'],
        entityIds: ['northwind-payments'],
        customerIds: ['acme'],
      },
    ],
    customers: [{ id: 'acme', name: 'Acme Ltd', country: 'DE', orgId: '4' }],
    contracts: [
      {
        id: 'acme-msa',
        customerId: 'acme',
        noticeHours: 24,
        trigger: 'Security incident affecting Customer Data',
        channel: 'Email to security@acme.example',
        reference: 'MSA §12.3',
      },
    ],
  };
}

function issuesOf(input: unknown): string[] {
  const result = parseImpactCatalogue(input);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

describe('parseImpactCatalogue', () => {
  it('accepts a well-formed catalogue', () => {
    expect(parseImpactCatalogue(catalogue()).success).toBe(true);
  });

  it('accepts an empty catalogue, which a site has before anything is described', () => {
    expect(
      parseImpactCatalogue({ schemaVersion: 1, services: [], customers: [], contracts: [] })
        .success,
    ).toBe(true);
  });

  it('accepts a customer whose country and JSM organisation are not known', () => {
    const input = catalogue();
    input.customers.push({ id: 'globex', name: 'Globex', country: null, orgId: null });
    expect(issuesOf(input)).toEqual([]);
  });

  it('rejects a country that is not an ISO 3166 alpha-2 code', () => {
    const input = catalogue();
    const [customer] = input.customers;
    if (customer) customer.country = 'Germany';
    expect(issuesOf(input)).toContain('Must be an ISO 3166 alpha-2 code');
  });

  it('rejects a data category it does not know', () => {
    const input = catalogue();
    const [service] = input.services;
    if (service) service.dataCategories = ['biometric' as never];
    expect(parseImpactCatalogue(input).success).toBe(false);
  });

  it('rejects a service that names a customer it does not have', () => {
    const input = catalogue();
    const [service] = input.services;
    if (service) service.customerIds = ['initech'];
    expect(issuesOf(input)).toContain('Service "auth-gateway" names unknown customer "initech"');
  });

  it('rejects a contract for a customer it does not have', () => {
    const input = catalogue();
    const [contract] = input.contracts;
    if (contract) contract.customerId = 'initech';
    expect(issuesOf(input)).toContain('Contract "acme-msa" names unknown customer "initech"');
  });

  it('rejects duplicate ids in each list', () => {
    const input = catalogue();
    const [service] = input.services;
    const [customer] = input.customers;
    const [contract] = input.contracts;
    if (service && customer && contract) {
      input.services.push(service);
      input.customers.push(customer);
      input.contracts.push(contract);
    }
    expect(issuesOf(input)).toEqual(
      expect.arrayContaining([
        'Duplicate service "auth-gateway"',
        'Duplicate customer "acme"',
        'Duplicate contract "acme-msa"',
      ]),
    );
  });

  it('rejects two customers linked to the same JSM organisation', () => {
    const input = catalogue();
    input.customers.push({ id: 'acme-2', name: 'Acme GmbH', country: 'DE', orgId: '4' });
    expect(issuesOf(input)).toContain('Two customers are linked to JSM organisation 4');
  });

  it('rejects a notice period that is not a whole number of hours', () => {
    const input = catalogue();
    const [contract] = input.contracts;
    if (contract) contract.noticeHours = 0;
    expect(parseImpactCatalogue(input).success).toBe(false);
  });
});
