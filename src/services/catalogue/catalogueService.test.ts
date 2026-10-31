import { describe, expect, it } from 'vitest';
import { DEMO_CATALOGUE, DEMO_PROFILE } from '../../domain/rules/builtin';
import { RuleError, ValidationError } from '../../platform/errors';
import type { SiteAccess } from '../../ports/access';
import { key } from '../../testing/draftFixtures';
import { createMemoryProfileStore } from '../../testing/fakes';
import { createMemoryCatalogueStore, fakeOrganizations } from '../../testing/impactFakes';
import { fakeUsers } from '../../testing/settingsFakes';
import { createCatalogueService } from './catalogueService';

const NOW = '2026-11-14T04:50:00.000Z';
const sha256 = (text: string) => String(text.length).padStart(64, '0');

function setup(
  options: { catalogue?: typeof DEMO_CATALOGUE | null; site?: SiteAccess; profile?: boolean } = {},
) {
  const catalogue = createMemoryCatalogueStore(
    options.catalogue === undefined ? DEMO_CATALOGUE : options.catalogue,
  );
  const service = createCatalogueService({
    catalogue,
    profiles: createMemoryProfileStore(options.profile === false ? null : DEMO_PROFILE),
    access: {
      forSite: () => Promise.resolve(options.site ?? { roles: ['account'], jiraAdmin: false }),
    },
    organizations: fakeOrganizations([
      { id: '4', name: 'Acme Ltd' },
      { id: '7', name: 'Initech' },
    ]),
    jira: fakeUsers([{ accountId: 'acc-ana', displayName: 'Ana Ferreira' }]),
    sha256,
    now: () => NOW,
  });
  return { service, catalogue };
}

const change = (
  c: Parameters<ReturnType<typeof setup>['service']['change']>[1]['change'],
  expectedVersion = 0,
) => ({
  change: c,
  expectedVersion,
  idempotencyKey: key(),
});
const initech = { id: 'initech', name: 'Initech Ireland Ltd', country: 'IE', orgId: '7' };

describe('CatalogueService.get (F1.2)', () => {
  it('shows the catalogue, the entities that may provide a service, and who may edit', async () => {
    const view = await setup().service.get('acc-ana');
    expect(view.catalogue).toEqual(DEMO_CATALOGUE);
    expect(view.entities.map((e) => e.id)).toEqual(DEMO_PROFILE.entities.map((e) => e.id));
    expect(view).toMatchObject({ canEdit: true, changed: { version: 0, by: null }, people: [] });
  });

  it('shows nothing yet on a fresh site, and no entities without a profile', async () => {
    const view = await setup({
      catalogue: null,
      profile: false,
      site: { roles: ['legal'], jiraAdmin: false },
    }).service.get('x');
    expect(view).toMatchObject({ catalogue: null, changed: null, entities: [], canEdit: false });
  });
});

describe('CatalogueService.change (F1.2 C3, C6)', () => {
  it('applies one change to the current catalogue and records who made it', async () => {
    const { service, catalogue } = setup();
    const view = await service.change(
      'acc-ana',
      change({ kind: 'customer.upsert', customer: initech }),
    );
    expect(view.catalogue?.customers.at(-1)).toEqual(initech);
    expect(view.changed).toEqual({ version: 1, at: NOW, by: 'acc-ana' });
    expect(view.people).toEqual([{ accountId: 'acc-ana', displayName: 'Ana Ferreira' }]);
    expect(catalogue.saved[0]?.by).toBe('acc-ana');
  });

  it('starts a catalogue on a site that had none', async () => {
    const view = await setup({ catalogue: null }).service.change(
      'acc-ana',
      change({ kind: 'customer.upsert', customer: initech }),
    );
    expect(view.catalogue).toEqual({
      schemaVersion: 1,
      services: [],
      customers: [initech],
      contracts: [],
    });
  });

  it('says why a change cannot be made', async () => {
    const { service } = setup();
    const refused = service.change('acc-ana', change({ kind: 'customer.remove', id: 'acme' }));
    await expect(refused).rejects.toBeInstanceOf(RuleError);
    await expect(refused).rejects.toThrow('Acme Ltd has 1 contract. Remove it first.');
  });

  it('refuses a change that would leave the catalogue invalid, saying why', async () => {
    const { service } = setup();
    const contract = { ...DEMO_CATALOGUE.contracts[0]!, id: 'ghost', customerId: 'nobody' };
    const refused = service.change('acc-ana', change({ kind: 'contract.upsert', contract }));
    await expect(refused).rejects.toBeInstanceOf(ValidationError);
    await expect(refused).rejects.toThrow('Contract "ghost" names unknown customer "nobody"');
  });

  it('says when the catalogue is full, before trying to store it', async () => {
    const long = 'x'.repeat(480);
    const contracts = Array.from({ length: 2000 }, (_, i) => ({
      id: `c-${String(i)}`,
      customerId: 'acme',
      noticeHours: 24,
      trigger: long,
      channel: long,
      reference: `Clause ${String(i)}`,
    }));
    const big = createMemoryCatalogueStore({ ...DEMO_CATALOGUE, contracts });
    const full = createCatalogueService({
      catalogue: big,
      profiles: createMemoryProfileStore(DEMO_PROFILE),
      access: { forSite: () => Promise.resolve({ roles: [], jiraAdmin: true }) },
      organizations: fakeOrganizations(),
      jira: fakeUsers(),
      sha256,
      now: () => NOW,
    });
    await expect(
      full.change('acc-ana', change({ kind: 'customer.upsert', customer: initech })),
    ).rejects.toThrow(/reached the most Clockwork can store/);
  });

  it('answers a repeated change from the record, and refuses a key used for another', async () => {
    const { service, catalogue } = setup();
    const input = change({ kind: 'customer.upsert', customer: initech });
    await service.change('acc-ana', input);
    await expect(service.change('acc-ana', input)).resolves.toMatchObject({
      changed: { version: 1 },
    });
    expect(catalogue.saved).toHaveLength(1);
    await expect(
      service.change('acc-ana', { ...input, change: { kind: 'service.remove', id: 'reporting' } }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('refuses a change that changes nothing, and one on top of a version it did not see', async () => {
    const { service } = setup();
    const acme = DEMO_CATALOGUE.customers.find((c) => c.id === 'acme')!;
    await expect(
      service.change('acc-ana', change({ kind: 'customer.upsert', customer: acme })),
    ).rejects.toThrow('Nothing changed.');
    await expect(
      service.change('acc-ana', change({ kind: 'customer.upsert', customer: initech }, 5)),
    ).rejects.toBeInstanceOf(RuleError);
  });
});

describe('CatalogueService.organizations and history', () => {
  it('offers the site’s JSM organisations to link a customer to', async () => {
    await expect(setup().service.organizations()).resolves.toEqual({
      organizations: [
        { id: '4', name: 'Acme Ltd' },
        { id: '7', name: 'Initech' },
      ],
    });
  });

  it('lists each version with who saved it and what changed', async () => {
    const { service } = setup();
    await service.change('acc-ana', change({ kind: 'customer.upsert', customer: initech }));
    const history = await service.history();
    expect(history.entries.map((e) => [e.version, e.by, e.changes.length])).toEqual([
      [1, 'acc-ana', 1],
      [
        0,
        null,
        DEMO_CATALOGUE.services.length +
          DEMO_CATALOGUE.customers.length +
          DEMO_CATALOGUE.contracts.length,
      ],
    ]);
    expect(history.entries[0]?.changes).toEqual([
      { kind: 'added', item: 'customer', id: 'initech', name: 'Initech Ireland Ltd' },
    ]);
    expect(history.people).toEqual([{ accountId: 'acc-ana', displayName: 'Ana Ferreira' }]);
    await expect(setup({ catalogue: null }).service.history()).resolves.toEqual({
      entries: [],
      people: [],
    });
  });
});
