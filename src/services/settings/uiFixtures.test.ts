import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { RoleMapping } from '@clockwork/shared';
import type { EntityProfile } from '@clockwork/shared/rules';
import { describe, expect, it } from 'vitest';
import type { RecordChange } from '../../domain/evidence/changes';
import { BUILTIN_REGIMES, DEMO_CATALOGUE, DEMO_PROFILE } from '../../domain/rules/builtin';
import type { SiteAccess } from '../../ports/access';
import type { TrackedIncident } from '../../ports/jira';
import {
  createMemoryIncidentStore,
  createMemoryProfileStore,
  createMemorySettingStore,
} from '../../testing/fakes';
import { createMemoryCatalogueStore, fakeOrganizations } from '../../testing/impactFakes';
import { createFakeDirectory, fakeUsers } from '../../testing/settingsFakes';
import { US_PROFILE } from '../../testing/usProfile';
import { createCatalogueService } from '../catalogue/catalogueService';
import { createProfileService } from '../profile/profileService';
import { createRegimeLibrary } from '../regimes/regimeLibrary';
import { createRolesService } from './rolesService';
import { createSetupService } from './setupService';

// The settings views the pages' UI tests and the preview render (F1.1),
// produced by the real services. Regenerate with UPDATE_UI_FIXTURES=1 after an
// intentional change.

const FILE = fileURLToPath(
  new URL('../../../packages/ui-shared/src/testing/fixtures/settings.json', import.meta.url),
);
const NOW = '2026-11-14T04:50:00.000Z';
const KEYS = [
  '5b6f0b1e-2a3c-4d5e-8f90-000000000001',
  '5b6f0b1e-2a3c-4d5e-8f90-000000000002',
  '5b6f0b1e-2a3c-4d5e-8f90-000000000003',
];
const sha256 = (text: string) => String(text.length).padStart(64, '0');
const PEOPLE = [
  { accountId: 'acc-ana', displayName: 'Ana Ferreira' },
  { accountId: 'acc-tomasz', displayName: 'Tomasz Nowak' },
];
const ADMIN: SiteAccess = { roles: [], jiraAdmin: true };
const RESPONDER: SiteAccess = { roles: [], jiraAdmin: false };

const CHECKOUT: TrackedIncident = {
  id: '10412',
  key: 'INC-412',
  summary: 'Card payments failing at checkout',
  projectKey: 'INC',
  projectName: 'Incidents',
  createdAt: '2026-11-14T01:12:00.000Z',
  assignee: null,
};
const GDPR_DECIDED: RecordChange = {
  kind: 'decision',
  rationale: 'Card data exposed',
  decision: {
    id: 'd-gdpr',
    regimeId: 'eu-gdpr',
    entityIds: ['northwind-payments'],
    kind: 'data_risk',
    outcome: 'risk',
    decidedAt: '2026-11-14T01:44:00.000Z',
    decidedBy: 'acc-tomasz',
  },
};

const MAPPED: RoleMapping = {
  schemaVersion: 1,
  roles: {
    compliance: [{ kind: 'group', groupId: 'g-compliance', name: 'compliance-team' }],
    legal: [
      { kind: 'group', groupId: 'g-legal', name: 'company-legal' },
      { kind: 'group', groupId: 'g-gone', name: 'old-legal' },
    ],
    account: [{ kind: 'project_role', roleId: 10100, name: 'Compliance' }],
  },
};

async function profileService(options: {
  readonly profile?: EntityProfile | null;
  readonly site?: SiteAccess;
  readonly decided?: boolean;
}) {
  const profiles = createMemoryProfileStore(
    options.profile === undefined ? DEMO_PROFILE : options.profile,
    '2026-11-01T09:00:00.000Z',
  );
  const incidents = createMemoryIncidentStore();
  if (options.decided === true) {
    await incidents.append({
      issueId: CHECKOUT.id,
      issueKey: CHECKOUT.key,
      expectedHead: null,
      idempotencyKey: 'seed-1',
      requestHash: 'r',
      change: GDPR_DECIDED,
      actor: 'acc-tomasz',
      at: '2026-11-14T01:44:00.000Z',
    });
  }
  return createProfileService({
    profiles,
    access: { forSite: () => Promise.resolve(options.site ?? ADMIN) },
    search: {
      recentIncidents: () => Promise.resolve([CHECKOUT]),
      incidentsByIds: () => Promise.resolve([]),
      project: () => Promise.resolve(null),
    },
    incidents,
    jira: fakeUsers(PEOPLE),
    regimes: BUILTIN_REGIMES,
    now: () => NOW,
    sha256,
  });
}

const payments = DEMO_PROFILE.entities[0];
if (!payments) throw new Error('demo profile has no entities');
// Northwind Payments is no longer a GDPR controller: GDPR's notices leave INC-412.
const NO_GDPR: EntityProfile = {
  ...DEMO_PROFILE,
  entities: DEMO_PROFILE.entities.map((e) =>
    e.id === payments.id
      ? { ...e, sectorTags: e.sectorTags.filter((tag) => tag !== 'gdpr_controller') }
      : e,
  ),
};
// A new entity whose NIS2 regulator is not named yet.
const WITH_IRELAND: EntityProfile = {
  ...DEMO_PROFILE,
  entities: [
    ...DEMO_PROFILE.entities,
    {
      id: 'northwind-cloud',
      name: 'Northwind Cloud Ltd',
      country: 'IE',
      zone: 'Europe/Dublin',
      calendar: 'ie-public',
      sectorTags: ['nis2_important', 'digital_infrastructure'],
      jurisdictions: ['EU', 'IE'],
      regulators: {},
      parentId: 'northwind-holdings',
    },
  ],
};

function catalogueService(
  catalogue: typeof DEMO_CATALOGUE | null,
  site: SiteAccess = { roles: ['account'], jiraAdmin: false },
) {
  return createCatalogueService({
    catalogue: createMemoryCatalogueStore(catalogue),
    profiles: createMemoryProfileStore(DEMO_PROFILE),
    access: { forSite: () => Promise.resolve(site) },
    organizations: fakeOrganizations([
      { id: '4', name: 'Acme Ltd' },
      { id: '11', name: 'Initech Ireland Ltd' },
    ]),
    jira: fakeUsers(PEOPLE),
    sha256,
    now: () => NOW,
  });
}

async function generate() {
  const setup = (profile: EntityProfile | null, mapping: RoleMapping | null, catalogue: boolean) =>
    createSetupService({
      profiles: createMemoryProfileStore(profile, '2026-11-01T09:00:00.000Z'),
      mapping: createMemorySettingStore(mapping),
      catalogue: createMemoryCatalogueStore(catalogue ? DEMO_CATALOGUE : null),
      regimes: BUILTIN_REGIMES,
      now: () => NOW,
    }).get();
  const roles = async (mapping: RoleMapping | null) => {
    const service = createRolesService({
      mapping: createMemorySettingStore(mapping),
      directory: createFakeDirectory(),
      jira: fakeUsers(PEOPLE),
      sha256,
      now: () => NOW,
    });
    return mapping === null
      ? service.get()
      : service.save('acc-ana', {
          roles: Object.fromEntries(
            Object.entries(mapping.roles).map(([role, principals]) => [
              role,
              principals
                .filter((p) => p.kind !== 'group' || p.groupId !== 'g-gone')
                .map((p) =>
                  p.kind === 'group'
                    ? { kind: 'group' as const, groupId: p.groupId }
                    : { kind: 'project_role' as const, roleId: p.roleId },
                ),
            ]),
          ),
          expectedVersion: 0,
          idempotencyKey: KEYS[0] ?? '',
        });
  };
  const editor = await profileService({});
  const saved = await editor.save('acc-ana', {
    profile: { ...DEMO_PROFILE, name: 'Northwind group' },
    expectedVersion: 0,
    reason: null,
    idempotencyKey: KEYS[1] ?? '',
  });
  const removedTaken = await profileService({ decided: true });
  const firstProfile = await profileService({ profile: null });
  return {
    setup: {
      fresh: await setup(null, null, false),
      demo: await setup(DEMO_PROFILE, null, true),
      mapped: await setup(WITH_IRELAND, MAPPED, true),
    },
    roles: {
      bootstrap: await roles(null),
      mapped: await roles(MAPPED),
      stale: await createRolesService({
        mapping: createMemorySettingStore(MAPPED),
        directory: createFakeDirectory(),
        jira: fakeUsers(PEOPLE),
        sha256,
        now: () => NOW,
      }).get(),
    },
    principals: await createRolesService({
      mapping: createMemorySettingStore<RoleMapping>(null),
      directory: createFakeDirectory(),
      jira: fakeUsers(PEOPLE),
      sha256,
      now: () => NOW,
    }).search({ query: '' }),
    profile: {
      none: await firstProfile.get('acc-ana'),
      noneReadOnly: await (await profileService({ profile: null, site: RESPONDER })).get('acc-x'),
      demo: await (await profileService({})).get('acc-ana'),
      readOnly: await (await profileService({ site: RESPONDER })).get('acc-x'),
      saved,
      incomplete: await (await profileService({ profile: WITH_IRELAND })).get('acc-ana'),
    },
    review: {
      first: await firstProfile.review({ profile: DEMO_PROFILE, expectedVersion: 0 }),
      removesRecorded: await removedTaken.review({ profile: NO_GDPR, expectedVersion: 0 }),
      addsEntity: await (
        await profileService({})
      ).review({
        profile: WITH_IRELAND,
        expectedVersion: 0,
      }),
    },
    history: { saved: await editor.history() },
    regimes: await (async () => {
      const library = (profile: EntityProfile | null) =>
        createRegimeLibrary({
          regimes: BUILTIN_REGIMES,
          profiles: createMemoryProfileStore(profile),
          now: () => NOW,
        });
      const demo = library(DEMO_PROFILE);
      return {
        list: await demo.list(),
        none: await library(null).list(),
        dora: await demo.get('eu-dora'),
        gdpr: await demo.get('eu-gdpr'),
        sec: await demo.get('us-sec-8k'),
        fca: await demo.get('uk-fca-pra'),
        // US regimes (ADR-41), for a profile whose parent they cover.
        us: await library(US_PROFILE).list(),
        nydfs: await library(US_PROFILE).get('us-nydfs-500'),
        nydfsPayment: await library(US_PROFILE).get('us-nydfs-500-17c'),
        hipaa: await library(US_PROFILE).get('us-hipaa'),
        circia: await library(US_PROFILE).get('us-circia'),
        soci: await demo.get('au-soci'),
        ransomware: await demo.get('au-ransomware'),
      };
    })(),
    catalogue: await (async () => {
      const edited = catalogueService(DEMO_CATALOGUE);
      const changed = await edited.change('acc-ana', {
        change: {
          kind: 'customer.upsert',
          customer: { id: 'initech', name: 'Initech Ireland Ltd', country: 'IE', orgId: '11' },
        },
        expectedVersion: 0,
        idempotencyKey: KEYS[2] ?? '',
      });
      return {
        demo: await catalogueService(DEMO_CATALOGUE).get('acc-ana'),
        readOnly: await catalogueService(DEMO_CATALOGUE, RESPONDER).get('acc-x'),
        none: await catalogueService(null).get('acc-ana'),
        changed,
        history: await edited.history(),
        organizations: await edited.organizations(),
      };
    })(),
  };
}

describe('UI settings fixtures', () => {
  it('match what the services produce', async () => {
    const generated = `${JSON.stringify(await generate(), null, 2)}\n`;
    if (process.env['UPDATE_UI_FIXTURES'] === '1') writeFileSync(FILE, generated);
    expect(readFileSync(FILE, 'utf8')).toBe(generated);
  });
});
