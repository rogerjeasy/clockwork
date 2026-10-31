import { createHash } from 'node:crypto';
import { EMPTY_CATALOGUE } from '@clockwork/shared/impact';
import { describe, expect, it } from 'vitest';
import { BUILTIN_REGIMES, DEMO_CATALOGUE, DEMO_PROFILE } from '../../domain/rules/builtin';
import { PermissionError, UpstreamUnavailable, ValidationError } from '../../platform/errors';
import type { ProjectAccess } from '../../ports/access';
import type { Organization } from '../../ports/organizations';
import {
  createMemoryIncidentStore,
  createMemoryProfileStore,
  createRecordingEvents,
  fakeJira,
  fixedAccess,
} from '../../testing/fakes';
import {
  createFakeServiceDesk,
  createMemoryCatalogueStore,
  fakeOrganizations,
} from '../../testing/impactFakes';
import { createImpactService } from './impactService';

const ISSUE = {
  id: '10042',
  key: 'INC-412',
  projectKey: 'INC',
  createdAt: '2026-11-14T01:12:00.000Z',
};
const RESPONDER: ProjectAccess = {
  roles: [],
  source: 'none',
  jiraAdmin: false,
  canEditIssues: true,
};
const VIEWER: ProjectAccess = { roles: [], source: 'none', jiraAdmin: false, canEditIssues: false };
const ADMIN: ProjectAccess = {
  roles: ['compliance', 'legal', 'dpo'],
  source: 'project_admin',
  jiraAdmin: true,
  canEditIssues: true,
};
const NOW = '2026-11-14T02:00:00.000Z';
let keys = 0;
const key = () => `00000000-0000-4000-8000-${String((keys += 1)).padStart(12, '0')}`;

function setup(
  options: {
    access?: ProjectAccess;
    profile?: boolean;
    catalogue?: typeof DEMO_CATALOGUE | null;
    organizations?: readonly Organization[] | 'unavailable';
    desk?: Parameters<typeof createFakeServiceDesk>[0];
    catalogueStore?: ReturnType<typeof createMemoryCatalogueStore>;
  } = {},
) {
  const incidents = createMemoryIncidentStore();
  const events = createRecordingEvents();
  const profiles = createMemoryProfileStore(options.profile === false ? null : DEMO_PROFILE);
  const catalogue =
    options.catalogueStore ??
    createMemoryCatalogueStore(
      options.catalogue === undefined ? DEMO_CATALOGUE : options.catalogue,
    );
  const desk = createFakeServiceDesk(options.desk);
  const impact = createImpactService({
    jira: fakeJira(ISSUE, [{ accountId: 'acc-tomasz', displayName: 'Tomasz Nowak' }]),
    incidents,
    profiles,
    catalogue,
    organizations: fakeOrganizations(options.organizations ?? []),
    serviceDesk: desk.desk,
    access: fixedAccess(options.access ?? RESPONDER),
    regimes: BUILTIN_REGIMES,
    demo: {
      profile: DEMO_PROFILE,
      catalogue: DEMO_CATALOGUE,
      serviceIds: ['auth-gateway', 'card-vault'],
      namedCustomerId: 'acme',
    },
    now: () => NOW,
    sha256: (input: string) => createHash('sha256').update(input).digest('hex'),
    events,
  });
  return { impact, incidents, events, profiles, catalogue, desk };
}

const set = (serviceIds: string[], reason: string | null = null) => ({
  serviceIds,
  reason,
  idempotencyKey: key(),
});

describe('ImpactService.get', () => {
  it('shows nothing recorded yet as a gap, with the catalogue to choose from', async () => {
    const view = await setup().impact.get('INC-412', 'acc-tomasz');
    expect(view).toMatchObject({
      issueKey: 'INC-412',
      generatedAt: NOW,
      awarenessAt: ISSUE.createdAt,
      access: { canEdit: true, canLoadDemo: false, canTrack: false },
    });
    expect(view.impact?.gaps).toEqual([{ kind: 'no_services_recorded' }]);
    expect(view.catalogue.services.map((service) => service.id)).toEqual([
      'auth-gateway',
      'card-vault',
      'merchant-portal',
      'reporting',
    ]);
    expect(view.catalogue.customers).toBe(12);
  });

  it('has no impact without an entity profile, which entities and regulators need', async () => {
    const view = await setup({ profile: false }).impact.get('INC-412', 'acc-tomasz');
    expect(view.impact).toBeNull();
  });

  it('resolves against an empty catalogue on a site that has not described itself', async () => {
    const view = await setup({
      catalogue: null,
      organizations: [{ id: '4', name: 'Acme' }],
    }).impact.get('INC-412', 'acc-tomasz');
    expect(view.catalogue).toEqual({ services: [], customers: 0 });
    expect(view.impact?.gaps).toContainEqual({
      kind: 'organization_not_in_catalogue',
      customerKeys: ['org:4'],
    });
  });

  it('offers the demo to a Jira admin while the catalogue is empty', async () => {
    const empty = await setup({ access: ADMIN, catalogue: EMPTY_CATALOGUE }).impact.get(
      'INC-412',
      'a',
    );
    expect(empty.access).toMatchObject({ canLoadDemo: true, canTrack: true });
    const filled = await setup({ access: ADMIN }).impact.get('INC-412', 'a');
    expect(filled.access.canLoadDemo).toBe(false);
  });

  it('offers no demo on a site with its own entity profile, where loading it would fail', async () => {
    const own = { ...DEMO_PROFILE, name: 'Contoso group' };
    const { impact, profiles } = setup({ access: ADMIN, catalogue: EMPTY_CATALOGUE });
    await profiles.save({
      doc: own,
      expectedVersion: 0,
      by: 'acc-admin',
      at: NOW,
      reason: null,
      idempotencyKey: 'own-profile',
      requestHash: 'r'.repeat(64),
    });
    const view = await impact.get('INC-412', 'a');
    expect(view.access.canLoadDemo).toBe(false);
  });

  it('keeps working when the Organizations field cannot be read, and says so', async () => {
    const view = await setup({ organizations: 'unavailable' }).impact.get('INC-412', 'a');
    expect(view.impact?.gaps).toContainEqual({ kind: 'organizations_unreadable' });
  });
});

describe('ImpactService.setServices', () => {
  it('records the services as evidence, names who did, and tells open panels', async () => {
    const { impact, incidents, events } = setup();
    const view = await impact.setServices(
      'INC-412',
      'acc-tomasz',
      set(['auth-gateway', 'card-vault']),
    );
    expect(view.impact?.recorded).toEqual({ by: 'acc-tomasz', at: NOW });
    expect(view.impact?.summary.customers.total).toBe(12);
    expect(view.people).toEqual([{ accountId: 'acc-tomasz', displayName: 'Tomasz Nowak' }]);
    expect(incidents.applied.map((request) => request.change)).toEqual([
      {
        kind: 'impact_services',
        services: [
          { id: 'auth-gateway', name: 'auth-gateway' },
          { id: 'card-vault', name: 'card-vault' },
        ],
        reason: null,
        by: 'acc-tomasz',
        at: NOW,
      },
    ]);
    expect(events.sent).toEqual(['acc-tomasz']);
  });

  it('answers a retry with the current impact instead of recording twice', async () => {
    const { impact, incidents } = setup();
    const request = set(['auth-gateway']);
    await impact.setServices('INC-412', 'acc-tomasz', request);
    await impact.setServices('INC-412', 'acc-tomasz', request);
    expect(incidents.applied).toHaveLength(1);
  });

  it('refuses a key reused for other content', async () => {
    const { impact } = setup();
    const request = set(['auth-gateway']);
    await impact.setServices('INC-412', 'acc-tomasz', request);
    await expect(
      impact.setServices('INC-412', 'acc-tomasz', { ...request, serviceIds: ['card-vault'] }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('re-validates and retries when another write moved the incident', async () => {
    const { impact, incidents } = setup();
    incidents.conflictNext(2);
    await impact.setServices('INC-412', 'acc-tomasz', set(['auth-gateway']));
    expect(incidents.applied).toHaveLength(1);
  });

  it('records nothing when the set is unchanged', async () => {
    const { impact, incidents } = setup();
    await impact.setServices('INC-412', 'acc-tomasz', set(['auth-gateway']));
    await impact.setServices('INC-412', 'acc-tomasz', set(['auth-gateway']));
    expect(incidents.applied).toHaveLength(1);
  });

  it('asks why when a service is removed', async () => {
    const { impact } = setup();
    await impact.setServices('INC-412', 'acc-tomasz', set(['auth-gateway', 'card-vault']));
    await expect(
      impact.setServices('INC-412', 'acc-tomasz', set(['auth-gateway'])),
    ).rejects.toBeInstanceOf(ValidationError);
    const view = await impact.setServices(
      'INC-412',
      'acc-tomasz',
      set(['auth-gateway'], 'card-vault was not involved'),
    );
    expect(view.impact?.services.map((service) => service.id)).toEqual(['auth-gateway']);
  });

  it('refuses a service the catalogue does not have', async () => {
    await expect(
      setup().impact.setServices('INC-412', 'acc-tomasz', set(['nope'])),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('needs Jira’s permission to edit the incident', async () => {
    await expect(
      setup({ access: VIEWER }).impact.setServices('INC-412', 'acc-x', set(['auth-gateway'])),
    ).rejects.toBeInstanceOf(PermissionError);
  });
});

describe('ImpactService.loadDemo (design D11, D13, D14)', () => {
  it('loads the profile, the catalogue with real organisations, and links this incident', async () => {
    const { impact, catalogue, desk, profiles } = setup({
      access: ADMIN,
      profile: false,
      catalogue: null,
    });
    const view = await impact.loadDemo('INC-412', 'acc-admin', { idempotencyKey: key() });
    expect(view.seed).toEqual({ organizations: 'linked' });
    await expect(profiles.get()).resolves.toEqual(DEMO_PROFILE);
    const customers = catalogue.stored()?.catalogue.customers ?? [];
    expect(customers.every((customer) => customer.orgId !== null)).toBe(true);
    expect(desk.onDesk.size).toBe(12);
    expect(desk.onIssue.get('INC-412')).toEqual([desk.orgs.get('Acme Ltd')]);
    expect(view.impact?.services.map((service) => service.id)).toEqual([
      'auth-gateway',
      'card-vault',
    ]);
    expect(view.impact?.summary.contracts.total).toBe(3);
  });

  it('still loads the catalogue when organisations cannot be created, and says why', async () => {
    const { impact, catalogue } = setup({
      access: ADMIN,
      catalogue: null,
      desk: { forbidden: 'create' },
    });
    const view = await impact.loadDemo('INC-412', 'acc-admin', { idempotencyKey: key() });
    expect(view.seed).toEqual({ organizations: 'not_permitted' });
    expect(catalogue.stored()?.catalogue.customers.every((c) => c.orgId === null)).toBe(true);
    expect(view.impact?.services).toHaveLength(2);
  });

  it('creates no organisation on a project without a service desk, and says so', async () => {
    const { impact, catalogue, desk } = setup({
      access: ADMIN,
      catalogue: null,
      desk: { noDesk: true },
    });
    const view = await impact.loadDemo('INC-412', 'acc-admin', { idempotencyKey: key() });
    expect(view.seed).toEqual({ organizations: 'no_service_desk' });
    expect(desk.orgs.size).toBe(0);
    expect(catalogue.stored()?.catalogue.customers).toHaveLength(12);
  });

  it('keeps organisations it created when adding them to the desk is refused', async () => {
    const { impact, catalogue } = setup({
      access: ADMIN,
      catalogue: null,
      desk: { forbidden: 'addToDesk' },
    });
    const view = await impact.loadDemo('INC-412', 'acc-admin', { idempotencyKey: key() });
    expect(view.seed).toEqual({ organizations: 'not_permitted' });
    expect(catalogue.stored()?.catalogue.customers.every((c) => c.orgId !== null)).toBe(true);
  });

  it('still links the incident when the Organizations field cannot be set', async () => {
    const { impact } = setup({ access: ADMIN, catalogue: null, desk: { issueFieldFails: true } });
    const view = await impact.loadDemo('INC-412', 'acc-admin', { idempotencyKey: key() });
    expect(view.seed).toEqual({ organizations: 'linked' });
    expect(view.impact?.services).toHaveLength(2);
  });

  it('asks to try again when someone else saved the catalogue meanwhile', async () => {
    const store = createMemoryCatalogueStore(null);
    const racing = { ...store, save: () => Promise.resolve({ kind: 'conflict' as const }) };
    await expect(
      setup({ access: ADMIN, catalogueStore: { ...racing, stored: store.stored } }).impact.loadDemo(
        'INC-412',
        'a',
        { idempotencyKey: key() },
      ),
    ).rejects.toBeInstanceOf(UpstreamUnavailable);
  });

  it('asks to try again when the demo’s key was used for something else', async () => {
    const store = createMemoryCatalogueStore(null);
    const reused = { ...store, save: () => Promise.resolve({ kind: 'key_reused' as const }) };
    await expect(
      setup({ access: ADMIN, catalogueStore: { ...reused, stored: store.stored } }).impact.loadDemo(
        'INC-412',
        'a',
        { idempotencyKey: key() },
      ),
    ).rejects.toBeInstanceOf(UpstreamUnavailable);
  });

  it('can be run again: nothing is duplicated and recorded services are kept', async () => {
    const { impact, incidents, desk } = setup({ access: ADMIN, catalogue: null });
    await impact.loadDemo('INC-412', 'acc-admin', { idempotencyKey: key() });
    await impact.setServices(
      'INC-412',
      'acc-admin',
      set(['auth-gateway', 'card-vault', 'reporting']),
    );
    const view = await impact.loadDemo('INC-412', 'acc-admin', { idempotencyKey: key() });
    expect(desk.orgs.size).toBe(12);
    expect(incidents.applied).toHaveLength(2);
    expect(view.impact?.services).toHaveLength(3);
  });

  it('never replaces a catalogue the site described itself', async () => {
    const own = {
      ...EMPTY_CATALOGUE,
      customers: [{ id: 'x', name: 'X', country: null, orgId: null }],
    };
    await expect(
      setup({ access: ADMIN, catalogue: own }).impact.loadDemo('INC-412', 'a', {
        idempotencyKey: key(),
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('is for Jira admins only', async () => {
    await expect(
      setup({ access: RESPONDER, catalogue: null }).impact.loadDemo('INC-412', 'a', {
        idempotencyKey: key(),
      }),
    ).rejects.toBeInstanceOf(PermissionError);
  });
});
