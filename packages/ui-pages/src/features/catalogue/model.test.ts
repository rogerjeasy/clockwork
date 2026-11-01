import { SETTINGS } from '@clockwork/ui-shared/testing';
import { describe, expect, it } from 'vitest';
import {
  contractDraft,
  contractFrom,
  contractName,
  contractProblems,
  customerDraft,
  customerFrom,
  customerProblems,
  serviceDraft,
  serviceFrom,
  serviceProblems,
  servicesListing,
} from './model';

const catalogue = SETTINGS.catalogue.demo.catalogue;
if (!catalogue) throw new Error('fixture has no catalogue');
const vault = catalogue.services.find((s) => s.id === 'card-vault')!;
const acme = catalogue.customers.find((c) => c.id === 'acme')!;
const msa = catalogue.contracts.find((c) => c.id === 'acme-msa')!;

describe('catalogue page model (F1.2)', () => {
  it('turns each stored item into a draft and back, unchanged', () => {
    expect(serviceFrom(serviceDraft(vault), catalogue)).toEqual(vault);
    expect(customerFrom(customerDraft(acme), catalogue)).toEqual(acme);
    expect(contractFrom(contractDraft(msa), catalogue)).toEqual(msa);
  });

  it('makes ids for new items from their names, unique and fixed once saved (C5)', () => {
    const service = serviceFrom(
      { ...serviceDraft(null), name: 'Card vault', criticality: 'critical' },
      catalogue,
    );
    expect(service.id).toBe('card-vault-2');
    const customer = customerFrom(
      { ...customerDraft(null), name: 'Initech Ireland Ltd' },
      catalogue,
    );
    expect(customer).toEqual({
      id: 'initech-ireland-ltd',
      name: 'Initech Ireland Ltd',
      country: null,
      orgId: null,
    });
    const contract = contractFrom(
      {
        ...contractDraft(null),
        customerId: 'acme',
        reference: 'DPA §9.1',
        notice: '48',
        trigger: 'Breach',
        channel: 'Email',
      },
      catalogue,
    );
    expect(contract).toMatchObject({ id: 'acme-dpa-9-1', customerId: 'acme', noticeHours: 48 });
    expect(
      serviceFrom({ ...serviceDraft(vault), description: '  ' }, catalogue).description,
    ).toBeUndefined();
  });

  it('says what a draft lacks', () => {
    expect(serviceProblems(serviceDraft(null))).toEqual({
      name: 'required',
      criticality: 'required',
    });
    expect(serviceProblems(serviceDraft(vault))).toEqual({});
    expect(customerProblems(customerDraft(null))).toEqual({ name: 'required' });
    expect(contractProblems(contractDraft(null))).toEqual({
      customerId: 'required',
      reference: 'required',
      notice: 'required',
      trigger: 'required',
      channel: 'required',
    });
    expect(contractProblems({ ...contractDraft(msa), notice: '1.5' })).toEqual({
      notice: 'invalid',
    });
    expect(contractProblems({ ...contractDraft(msa), notice: '0' })).toEqual({ notice: 'invalid' });
  });

  it('names a contract by its customer and clause', () => {
    expect(contractName(catalogue, msa)).toBe('Acme Ltd · MSA §12.3');
    expect(contractName(catalogue, { ...msa, customerId: 'gone' })).toBe('MSA §12.3');
  });

  it('counts the services a customer leaves when removed', () => {
    expect(servicesListing(catalogue, 'acme')).toBe(
      catalogue.services.filter((s) => s.customerIds.includes('acme')).length,
    );
  });
});
