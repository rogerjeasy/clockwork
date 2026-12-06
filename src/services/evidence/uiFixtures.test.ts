import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { RecordChange } from '../../domain/evidence/changes';
import {
  BUILTIN_REGIMES,
  BUILTIN_TEMPLATES,
  DEMO_CATALOGUE,
  DEMO_PROFILE,
} from '../../domain/rules/builtin';
import type { ProjectAccess } from '../../ports/access';
import type { JiraUser } from '../../ports/jira';
import {
  createMemoryIncidentStore,
  createMemoryProfileStore,
  createRecordingEvents,
  fakeJira,
  fixedAccess,
} from '../../testing/fakes';
import { createMemoryCatalogueStore, fakeOrganizations } from '../../testing/impactFakes';
import { createEvidenceService } from './evidenceService';

// The Evidence tab views the UI tests and the preview render, produced by the
// real service from a chain recorded as INC-412 unfolded. Regenerate with
// UPDATE_UI_FIXTURES=1 after an intentional change.

const FILE = fileURLToPath(
  new URL('../../../packages/ui-shared/src/testing/fixtures/evidence.json', import.meta.url),
);
const ISSUE = {
  id: '10412',
  key: 'INC-412',
  summary: 'Card payments failing at checkout',
  projectKey: 'INC',
  createdAt: '2026-11-14T01:12:00.000Z',
};
const COMPLIANCE: ProjectAccess = {
  roles: ['compliance', 'legal', 'dpo'],
  source: 'project_admin',
  jiraAdmin: false,
  canEditIssues: true,
};
const AUDITOR: ProjectAccess = { ...COMPLIANCE, roles: ['auditor'], source: 'mapped' };
const PEOPLE: readonly JiraUser[] = [
  { accountId: 'acc-tomasz', displayName: 'Tomasz Nowak' },
  { accountId: 'acc-priya', displayName: 'Priya Varga' },
];
const DORA = 'northwind-payments:eu-dora:initial';
const HASH = createHash('sha256').update('DORA initial notification, version 2').digest('hex');
const sha256 = (input: string) => createHash('sha256').update(input).digest('hex');
let keys = 0;
const key = () => `00000000-0000-4000-8000-${String((keys += 1)).padStart(12, '0')}`;

/** INC-412 from awareness to the DORA initial notification filed at 05:40. */
const STORY: readonly (readonly [string, string, RecordChange])[] = [
  [
    '2026-11-14T01:20:00.000Z',
    'acc-tomasz',
    {
      kind: 'impact_services',
      services: [
        { id: 'auth-gateway', name: 'auth-gateway' },
        { id: 'card-vault', name: 'card-vault' },
      ],
      reason: null,
      by: 'acc-tomasz',
      at: '2026-11-14T01:20:00.000Z',
    },
  ],
  [
    '2026-11-14T01:40:00.000Z',
    'acc-tomasz',
    {
      kind: 'fact',
      fact: {
        path: 'incident.downtimeHours',
        entityId: 'northwind-payments',
        entry: { kind: 'value', value: 3 },
        note: 'From the incident bridge: card authorisations down since 01:05.',
        by: 'acc-tomasz',
        at: '2026-11-14T01:40:00.000Z',
      },
    },
  ],
  [
    '2026-11-14T01:44:00.000Z',
    'acc-tomasz',
    {
      kind: 'decision',
      rationale: 'Critical service down for more than two hours; clients in five Member States.',
      decision: {
        id: 'd-dora',
        regimeId: 'eu-dora',
        entityIds: ['northwind-payments'],
        kind: 'classification',
        outcome: 'major',
        decidedAt: '2026-11-14T01:44:00.000Z',
        decidedBy: 'acc-tomasz',
        basis: {
          factsHash: sha256('facts at 01:44'),
          awarenessAt: ISSUE.createdAt,
          regimeVersion: '2026.10',
          reviewed: true,
          facts: [
            {
              path: 'incident.downtimeHours',
              entityId: 'northwind-payments',
              value: 3,
              bound: 'exact',
              source: {
                kind: 'entered',
                by: 'acc-tomasz',
                at: '2026-11-14T01:40:00.000Z',
                note: null,
                overrides: false,
              },
            },
            {
              path: 'incident.memberStatesAffected',
              entityId: 'northwind-payments',
              value: 5,
              bound: 'at_least',
              source: { kind: 'derived', from: 'impact' },
            },
          ],
          assessments: [],
        },
      },
    },
  ],
  [
    '2026-11-14T03:20:00.000Z',
    'acc-tomasz',
    {
      kind: 'draft',
      draft: {
        id: 'v2',
        obligationKey: DORA,
        version: 2,
        template: { id: 'eu-dora', version: '2026.10', report: 'initial' },
        fields: {
          '2.4': {
            value: 'Card authorisations for EU customers have failed since 01:05 CET.',
            origin: 'person',
            sources: [],
          },
          '2.6': {
            value: ['IE', 'DE', 'FR', 'ES', 'NL'],
            origin: 'filled',
            sources: ['impact.memberStates'],
          },
          '2.10': { value: null, origin: 'missing', sources: [] },
        },
        contentHash: HASH,
        savedBy: 'acc-tomasz',
        savedAt: '2026-11-14T03:20:00.000Z',
      },
    },
  ],
  [
    '2026-11-14T04:15:00.000Z',
    'system',
    {
      kind: 'escalation',
      obligationKey: DORA,
      threshold: 0.75,
      clockId: 'from_classification',
      startedAt: '2026-11-14T01:44:00.000Z',
      dueAt: '2026-11-14T05:44:00.000Z',
      extensionId: null,
      mentioned: ['acc-tomasz'],
    },
  ],
  [
    '2026-11-14T04:30:00.000Z',
    'acc-tomasz',
    {
      kind: 'approval_requested',
      request: {
        id: 'r1',
        obligationKey: DORA,
        version: 2,
        roles: ['legal'],
        mentioned: ['acc-priya'],
        by: 'acc-tomasz',
        at: '2026-11-14T04:30:00.000Z',
      },
    },
  ],
  [
    '2026-11-14T05:00:00.000Z',
    'acc-priya',
    {
      kind: 'draft_approved',
      approval: {
        id: 'a1',
        obligationKey: DORA,
        version: 2,
        contentHash: HASH,
        role: 'legal',
        by: 'acc-priya',
        at: '2026-11-14T05:00:00.000Z',
        comment: 'Checked against the CBI form.',
      },
    },
  ],
  [
    '2026-11-14T05:35:00.000Z',
    'acc-tomasz',
    {
      kind: 'draft_exported',
      exported: {
        id: 'x1',
        obligationKey: DORA,
        version: 2,
        contentHash: HASH,
        format: 'pdf',
        masked: 0,
        by: 'acc-tomasz',
        at: '2026-11-14T05:35:00.000Z',
      },
    },
  ],
  [
    '2026-11-14T05:52:00.000Z',
    'acc-tomasz',
    {
      kind: 'submission',
      submission: {
        id: 's1',
        obligationKey: DORA,
        submittedAt: '2026-11-14T05:40:00.000Z',
        recordedAt: '2026-11-14T05:52:00.000Z',
        recordedBy: 'acc-tomasz',
        channel: 'portal',
        reference: 'CBI-2026-00412',
        draft: { version: 2, contentHash: HASH },
      },
    },
  ],
];

interface Options {
  readonly users?: readonly JiraUser[] | 'forbidden';
  readonly story?: typeof STORY;
  /** Someone edits the stored rationale of event 3 after it was recorded. */
  readonly tampered?: boolean;
}

async function service(access: ProjectAccess, options: Options = {}) {
  const store = createMemoryIncidentStore();
  for (const [at, actor, change] of options.story ?? STORY) {
    await store.append({
      issueId: ISSUE.id,
      issueKey: ISSUE.key,
      expectedHead: (await store.load(ISSUE.id)).head,
      idempotencyKey: key(),
      requestHash: 'r',
      change,
      actor,
      at,
    });
  }
  const incidents = options.tampered
    ? {
        ...store,
        chain: async (issueId: string) =>
          (await store.chain(issueId)).map((event) =>
            event.seq === 3
              ? { ...event, payload: { ...event.payload, rationale: 'Not major after all.' } }
              : event,
          ),
      }
    : store;
  return createEvidenceService({
    jira: fakeJira(ISSUE, options.users ?? PEOPLE),
    incidents,
    profiles: createMemoryProfileStore(DEMO_PROFILE),
    catalogue: createMemoryCatalogueStore(DEMO_CATALOGUE),
    organizations: fakeOrganizations([]),
    access: fixedAccess(access),
    regimes: BUILTIN_REGIMES,
    templates: BUILTIN_TEMPLATES,
    // The views never render a file.
    noticeRenderer: { pdf: () => Promise.reject(new Error('not rendered here')) },
    recordRenderer: { recordPdf: () => Promise.reject(new Error('not rendered here')) },
    archive: { zip: () => new Uint8Array() },
    recordQueue: {
      incidentChanged: () => Promise.resolve(),
      incidentNow: () => Promise.resolve(),
      readersChanged: () => Promise.resolve(),
    },
    sha256Bytes: () => '',
    logger: { error: () => undefined },
    now: () => '2026-11-14T06:10:00.000Z',
    newId: () => 'id',
    sha256,
    events: createRecordingEvents(),
  });
}

async function generate() {
  const full = await service(COMPLIANCE);
  return {
    full: await full.get('INC-412', 'acc-tomasz'),
    auditor: await (await service(AUDITOR)).get('INC-412', 'acc-auditor'),
    namesUnavailable: await (
      await service(COMPLIANCE, { users: 'forbidden' })
    ).get('INC-412', 'acc-tomasz'),
    empty: await (await service(COMPLIANCE, { story: [] })).get('INC-412', 'acc-tomasz'),
    verified: await full.verify('INC-412', 'acc-tomasz'),
    replay: await full.replay('INC-412', 'acc-tomasz'),
    broken: await (await service(COMPLIANCE, { tampered: true })).verify('INC-412', 'acc-tomasz'),
  };
}

describe('UI evidence fixtures', () => {
  it('match what the service produces', async () => {
    const generated = `${JSON.stringify(await generate(), null, 2)}\n`;
    if (process.env['UPDATE_UI_FIXTURES'] === '1') writeFileSync(FILE, generated);
    expect(readFileSync(FILE, 'utf8')).toBe(generated);
  });
});
