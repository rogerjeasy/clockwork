import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { AgentFactProposal, ClassifyView, InputOf } from '@clockwork/shared';
import type { ImpactCatalogue } from '@clockwork/shared/impact';
import { describe, expect, it } from 'vitest';
import type { EntityProfile } from '@clockwork/shared/rules';
import international from '../../../rules/golden/international.profile.json';
import {
  BUILTIN_REGIMES,
  DEMO_CATALOGUE,
  DEMO_PROFILE,
  loadProfile,
} from '../../domain/rules/builtin';
import type { RecordChange } from '../../domain/evidence/changes';
import type { ProjectAccess } from '../../ports/access';
import {
  createMemoryIncidentStore,
  createMemoryProfileStore,
  createRecordingEvents,
  fakeIncidentText,
  fakeJira,
} from '../../testing/fakes';
import { createMemoryCatalogueStore, fakeOrganizations } from '../../testing/impactFakes';
import { createClassifyService } from './classifyService';

// The Classify views the UI tests and the preview render, produced by the
// real engine and service. Regenerate with UPDATE_UI_FIXTURES=1.

const FILE = fileURLToPath(
  new URL('../../../packages/ui-shared/src/testing/fixtures/classify.json', import.meta.url),
);
const AWARENESS = '2026-11-14T01:12:00.000Z';
const NOW = '2026-11-14T01:44:00.000Z';
const COMPLIANCE: ProjectAccess = {
  roles: ['compliance', 'legal', 'dpo'],
  source: 'project_admin',
  jiraAdmin: false,
  canEditIssues: true,
};
const VIEWER: ProjectAccess = { roles: [], source: 'none', jiraAdmin: false, canEditIssues: false };
const SEEDED: ImpactCatalogue = {
  ...DEMO_CATALOGUE,
  customers: DEMO_CATALOGUE.customers.map((c, i) => ({ ...c, orgId: String(i + 1) })),
};

const services: RecordChange = {
  kind: 'impact_services',
  services: [
    { id: 'auth-gateway', name: 'auth-gateway' },
    { id: 'card-vault', name: 'card-vault' },
  ],
  reason: null,
  by: 'acc-tomasz',
  at: '2026-11-14T01:20:00.000Z',
};
const downtime: InputOf<'v1.facts.record'> = {
  path: 'incident.downtimeHours',
  entityId: 'northwind-payments',
  entry: { kind: 'value', value: 3 },
  note: 'Card authorisations failing since 01:10',
  idempotencyKey: '00000000-0000-4000-8000-000000000001',
};

// What an agent read in the Northwind incident (ADR-49): the description and one comment.
const DESCRIPTION =
  'Responder update: 18% of our clients cannot take card payments, and authorisations are failing for every card scheme.';
const COMMENTS = {
  '10021': 'The card schemes estimate 4 hours before authorisations recover.',
};
const proposals: readonly AgentFactProposal[] = [
  {
    factPath: 'incident.clientsAffectedPercent',
    entityId: 'northwind-payments',
    value: 18,
    quote: '18% of our clients cannot take card payments',
    source: 'description',
  },
  {
    factPath: 'incident.downtimeHours',
    entityId: 'northwind-payments',
    value: 4,
    quote: 'estimate 4 hours before authorisations recover',
    source: 'comment',
    commentId: '10021',
  },
];

async function view(options: {
  readonly facts?: readonly InputOf<'v1.facts.record'>[];
  /** Proposed by an agent Maya ran, after the facts were entered. */
  readonly proposals?: readonly AgentFactProposal[];
  readonly decision?: boolean;
  readonly access?: ProjectAccess;
  readonly profile?: boolean | EntityProfile;
  /** False: nobody has recorded the affected services, so every entity is in scope. */
  readonly services?: boolean;
}): Promise<ClassifyView> {
  let access = COMPLIANCE;
  let ids = 0;
  const incidents = createMemoryIncidentStore();
  const change = (c: RecordChange, at: string, key: string) => {
    incidents.applied.push({
      issueId: '10412',
      issueKey: 'INC-412',
      expectedHead: null,
      idempotencyKey: key,
      requestHash: key,
      change: c,
      actor: 'acc-tomasz',
      at,
    });
  };
  if (options.services !== false) {
    change(services, services.kind === 'impact_services' ? services.at : NOW, 'services');
  }
  const service = createClassifyService({
    jira: fakeJira({ id: '10412', key: 'INC-412', projectKey: 'INC', createdAt: AWARENESS }, [
      { accountId: 'acc-tomasz', displayName: 'Tomasz Nowak' },
      { accountId: 'acc-maya', displayName: 'Maya Lind' },
    ]),
    incidents,
    profiles: createMemoryProfileStore(
      options.profile === false
        ? null
        : options.profile === true || options.profile === undefined
          ? DEMO_PROFILE
          : options.profile,
    ),
    catalogue: createMemoryCatalogueStore(SEEDED),
    organizations: fakeOrganizations([{ id: '3', name: 'Acme Ltd' }]),
    access: {
      forProject: () => Promise.resolve(access),
      forSite: () => Promise.resolve({ roles: [], jiraAdmin: access.jiraAdmin }),
      jiraAdmin: () => Promise.resolve(access.jiraAdmin),
      holders: () => Promise.resolve([]),
    },
    regimes: BUILTIN_REGIMES,
    now: () => NOW,
    sha256: (input) => createHash('sha256').update(input).digest('hex'),
    events: createRecordingEvents(),
    incidentText: fakeIncidentText(DESCRIPTION, COMMENTS),
    newId: () => `fact-proposal-${String((ids += 1))}`,
  });
  for (const fact of options.facts ?? []) await service.recordFact('INC-412', 'acc-tomasz', fact);
  if (options.proposals) await service.proposeFacts('INC-412', 'acc-maya', options.proposals);
  if (options.decision) {
    change(
      {
        kind: 'decision',
        rationale: 'Critical card authorisation down over 2 h in five member states.',
        decision: {
          id: 'd1',
          regimeId: 'eu-dora',
          entityIds: ['northwind-payments'],
          kind: 'classification',
          outcome: 'major',
          decidedAt: NOW,
          decidedBy: 'acc-tomasz',
        },
      },
      NOW,
      'decision',
    );
  }
  access = options.access ?? COMPLIANCE;
  return service.get('INC-412', 'acc-viewer');
}

async function generate(): Promise<Record<string, ClassifyView>> {
  return {
    demo: await view({}),
    major: await view({ facts: [downtime] }),
    decided: await view({ facts: [downtime], decision: true }),
    readOnly: await view({ facts: [downtime], access: VIEWER }),
    // ADR-49: an agent's proposals wait beside their facts; one differs from Tomasz's value.
    proposed: await view({ facts: [downtime], proposals }),
    noProfile: await view({ profile: false }),
    // International regimes (ADR-42), on the golden-test profile.
    international: await view({ profile: loadProfile(international), services: false }),
  };
}

describe('UI classify fixtures', () => {
  it('match what the engine and service produce', async () => {
    const generated = `${JSON.stringify(await generate(), null, 2)}\n`;
    if (process.env['UPDATE_UI_FIXTURES'] === '1') writeFileSync(FILE, generated);
    expect(readFileSync(FILE, 'utf8')).toBe(generated);
  });
});
