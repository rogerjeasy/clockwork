import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { ImpactView } from '@clockwork/shared';
import type { ImpactCatalogue } from '@clockwork/shared/impact';
import { describe, expect, it } from 'vitest';
import {
  BUILTIN_REGIMES,
  DEMO_CATALOGUE,
  DEMO_LINKS,
  DEMO_PROFILE,
} from '../../domain/rules/builtin';
import type { ProjectAccess } from '../../ports/access';
import type { Organization } from '../../ports/organizations';
import {
  createMemoryIncidentStore,
  createMemoryProfileStore,
  createRecordingEvents,
  fakeJira,
} from '../../testing/fakes';
import {
  createFakeServiceDesk,
  createMemoryCatalogueStore,
  fakeOrganizations,
} from '../../testing/impactFakes';
import { createImpactService } from './impactService';

// The impact views the UI tests and the preview render, produced by the real
// resolver and service. Regenerate with UPDATE_UI_FIXTURES=1 after an
// intentional change.

const FILE = fileURLToPath(
  new URL('../../../packages/ui-shared/src/testing/fixtures/impacts.json', import.meta.url),
);
const AWARENESS = '2026-11-14T01:12:00.000Z';
const NOW = '2026-11-14T04:50:00.000Z';
const COMPLIANCE: ProjectAccess = {
  roles: ['compliance', 'legal', 'dpo'],
  source: 'project_admin',
  jiraAdmin: false,
  canEditIssues: true,
};
const ADMIN: ProjectAccess = { ...COMPLIANCE, jiraAdmin: true };
const VIEWER: ProjectAccess = { roles: [], source: 'none', jiraAdmin: false, canEditIssues: false };

// The demo catalogue after the seed linked its customers to JSM organisations 1–12.
const SEEDED: ImpactCatalogue = {
  ...DEMO_CATALOGUE,
  customers: DEMO_CATALOGUE.customers.map((customer, index) => ({
    ...customer,
    orgId: String(index + 1),
  })),
};
const ACME = { id: '3', name: 'Acme Ltd' };

async function view(options: {
  readonly catalogue?: ImpactCatalogue | null;
  readonly linked?: readonly string[];
  readonly organizations?: readonly Organization[] | 'unavailable';
  readonly access?: ProjectAccess;
  readonly profile?: boolean;
}): Promise<ImpactView> {
  let now = '2026-11-14T01:20:00.000Z';
  let access = COMPLIANCE;
  const impact = createImpactService({
    jira: fakeJira({ id: '10412', key: 'INC-412', projectKey: 'INC', createdAt: AWARENESS }, [
      { accountId: 'acc-tomasz', displayName: 'Tomasz Nowak' },
    ]),
    incidents: createMemoryIncidentStore(),
    profiles: createMemoryProfileStore(options.profile === false ? null : DEMO_PROFILE),
    catalogue: createMemoryCatalogueStore(
      options.catalogue === undefined ? SEEDED : options.catalogue,
    ),
    organizations: fakeOrganizations(options.organizations ?? [ACME]),
    serviceDesk: createFakeServiceDesk().desk,
    access: {
      forProject: () => Promise.resolve(access),
      forSite: () => Promise.resolve({ roles: [], jiraAdmin: access.jiraAdmin }),
      jiraAdmin: () => Promise.resolve(access.jiraAdmin),
      holders: () => Promise.resolve([]),
    },
    regimes: BUILTIN_REGIMES,
    demo: { profile: DEMO_PROFILE, catalogue: DEMO_CATALOGUE, ...DEMO_LINKS },
    now: () => now,
    sha256: (input) => createHash('sha256').update(input).digest('hex'),
    events: createRecordingEvents(),
  });
  if (options.linked) {
    await impact.setServices('INC-412', 'acc-tomasz', {
      serviceIds: [...options.linked],
      reason: null,
      idempotencyKey: '00000000-0000-4000-8000-000000000001',
    });
  }
  now = NOW;
  access = options.access ?? COMPLIANCE;
  return impact.get('INC-412', 'acc-viewer');
}

async function generate(): Promise<Record<string, ImpactView>> {
  const linked = DEMO_LINKS.serviceIds;
  return {
    demo: await view({ linked }),
    nothingRecorded: await view({ organizations: [] }),
    emptyCatalogueAdmin: await view({ catalogue: null, organizations: [], access: ADMIN }),
    emptyCatalogueViewer: await view({ catalogue: null, organizations: [], access: VIEWER }),
    gaps: await view({
      linked,
      catalogue: {
        ...SEEDED,
        customers: SEEDED.customers.map((customer) =>
          customer.id === 'highland' ? { ...customer, country: null } : customer,
        ),
      },
      organizations: [ACME, { id: '99', name: 'Initech Ireland Ltd' }],
    }),
    organizationsUnavailable: await view({ linked, organizations: 'unavailable' }),
    readOnly: await view({ linked, access: VIEWER }),
    noProfile: await view({ profile: false, organizations: [] }),
  };
}

describe('UI impact fixtures', () => {
  it('match what the resolver and service produce', async () => {
    const generated = `${JSON.stringify(await generate(), null, 2)}\n`;
    if (process.env['UPDATE_UI_FIXTURES'] === '1') writeFileSync(FILE, generated);
    expect(readFileSync(FILE, 'utf8')).toBe(generated);
  });
});
