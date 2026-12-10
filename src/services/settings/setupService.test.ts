import type { RoleMapping } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import { BUILTIN_REGIMES, DEMO_CATALOGUE, DEMO_PROFILE } from '../../domain/rules/builtin';
import { createMemoryProfileStore, createMemorySettingStore } from '../../testing/fakes';
import { createMemoryCatalogueStore } from '../../testing/impactFakes';
import { createSetupService } from './setupService';

const NOW = '2026-11-14T04:50:00.000Z';

function setup(
  options: {
    profile?: typeof DEMO_PROFILE | null;
    mapping?: RoleMapping;
    catalogue?: boolean;
  } = {},
) {
  return createSetupService({
    profiles: createMemoryProfileStore(
      options.profile === undefined ? DEMO_PROFILE : options.profile,
      '2026-11-01T09:00:00.000Z',
    ),
    mapping: createMemorySettingStore<RoleMapping>(options.mapping ?? null),
    catalogue: createMemoryCatalogueStore(options.catalogue === false ? null : DEMO_CATALOGUE),
    regimes: BUILTIN_REGIMES,
    now: () => NOW,
  });
}

describe('SetupService.get (F1.1 P10)', () => {
  it('says what a fresh site lacks: a profile, role mapping and a catalogue', async () => {
    const view = await setup({ profile: null, catalogue: false }).get();
    expect(view).toMatchObject({
      generatedAt: NOW,
      profile: { status: 'missing', entities: [], readiness: [], changed: null },
      catalogue: null,
    });
    expect(view.roles).toEqual([
      { role: 'compliance', holding: 'project_admins', mapped: 0 },
      { role: 'legal', holding: 'project_admins', mapped: 0 },
      { role: 'dpo', holding: 'project_admins', mapped: 0 },
      { role: 'account', holding: 'nobody', mapped: 0 },
      { role: 'executive', holding: 'nobody', mapped: 0 },
      { role: 'auditor', holding: 'nobody', mapped: 0 },
    ]);
    expect(view.regimes.map((regime) => regime.id)).toEqual(BUILTIN_REGIMES.map((r) => r.id));
  });

  it('reads a complete profile as ready, with what each entity starts', async () => {
    const view = await setup({
      mapping: {
        schemaVersion: 1,
        roles: { legal: [{ kind: 'group', groupId: 'g', name: 'legal' }] },
      },
    }).get();
    expect(view.profile).toMatchObject({
      status: 'ready',
      entities: [
        { id: 'northwind-payments', name: 'Northwind Payments Ltd' },
        { id: 'northwind-digital', name: 'Northwind Digital Services Ltd' },
        { id: 'northwind-holdings', name: 'Northwind Holdings Inc.' },
      ],
      changed: { version: 0, at: '2026-11-01T09:00:00.000Z', by: null },
    });
    expect(view.roles[1]).toEqual({ role: 'legal', holding: 'mapped', mapped: 1 });
    expect(view.catalogue).toEqual({
      services: DEMO_CATALOGUE.services.length,
      customers: DEMO_CATALOGUE.customers.length,
    });
  });

  it('reads a profile with a regulator missing as incomplete', async () => {
    const view = await setup({
      profile: {
        ...DEMO_PROFILE,
        entities: DEMO_PROFILE.entities.map((e) => ({ ...e, regulators: {} })),
      },
    }).get();
    expect(view.profile.status).toBe('incomplete');
    expect(view.profile.readiness[0]?.missing).toEqual(['dora', 'gdpr', 'ico']);
  });
});

describe('SetupService.get, the Confluence record (F7 C9)', () => {
  const record = {
    status: 'ready' as const,
    space: { key: 'CWRR', url: null, managedAccess: true, readerGroups: 1 },
    projectRolesOnly: false,
  };

  it('says where the Confluence record stands', async () => {
    const service = createSetupService({
      profiles: createMemoryProfileStore(DEMO_PROFILE, '2026-11-01T09:00:00.000Z'),
      mapping: createMemorySettingStore<RoleMapping>(null),
      catalogue: createMemoryCatalogueStore(DEMO_CATALOGUE),
      regimes: BUILTIN_REGIMES,
      now: () => NOW,
      record: () => Promise.resolve(record),
    });
    await expect(service.get()).resolves.toMatchObject({ record });
  });

  it('still shows the rest of the page when Confluence cannot be asked', async () => {
    const service = createSetupService({
      profiles: createMemoryProfileStore(DEMO_PROFILE, '2026-11-01T09:00:00.000Z'),
      mapping: createMemorySettingStore<RoleMapping>(null),
      catalogue: createMemoryCatalogueStore(DEMO_CATALOGUE),
      regimes: BUILTIN_REGIMES,
      now: () => NOW,
      record: () => Promise.reject(new Error('Confluence is down')),
    });
    const view = await service.get();
    expect(view.record).toBeUndefined();
    expect(view.profile.status).toBe('ready');
  });
});

describe('SetupService.get: the site (F12)', () => {
  const base = {
    profiles: createMemoryProfileStore(null, '2026-11-01T09:00:00.000Z'),
    mapping: createMemorySettingStore<RoleMapping>(null),
    catalogue: createMemoryCatalogueStore(null),
    regimes: BUILTIN_REGIMES,
    now: () => NOW,
  };
  const INC = { key: 'INC', id: '10000', name: 'Incidents', issueTypeId: '10004' };

  it('lists the incident projects it found', async () => {
    const view = await createSetupService({
      ...base,
      incidentProjects: () => Promise.resolve([INC]),
    }).get();
    expect(view.site).toEqual({ projects: 'read', incidentProjects: [INC] });
  });

  it('says Jira would not list them, and shows the rest of the page', async () => {
    const view = await createSetupService({
      ...base,
      incidentProjects: () => Promise.reject(new Error('Jira is down')),
    }).get();
    expect(view.site).toEqual({ projects: 'unavailable', incidentProjects: [] });
    expect(view.profile.status).toBe('missing');
  });
});
