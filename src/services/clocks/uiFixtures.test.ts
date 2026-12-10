import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Board } from '@clockwork/shared';
import type { EntityProfile } from '@clockwork/shared/rules';
import { describe, expect, it } from 'vitest';
import international from '../../../rules/golden/international.profile.json';
import {
  BUILTIN_REGIMES,
  DEMO_CATALOGUE,
  DEMO_PROFILE,
  loadProfile,
} from '../../domain/rules/builtin';
import { createMemoryCatalogueStore } from '../../testing/impactFakes';
import type { RecordChange } from '../../domain/evidence/changes';
import type { ProjectAccess } from '../../ports/access';
import {
  createMemoryIncidentStore,
  createMemoryProfileStore,
  createRecordingEvents,
  fakeJira,
} from '../../testing/fakes';
import { createClockService } from './clockService';
import { US_PROFILE } from '../../testing/usProfile';

// The boards the UI tests and the preview render, produced by the real engine
// and service so screens are always built against true output. Regenerate with
// UPDATE_UI_FIXTURES=1 after an intentional change.

const FILE = fileURLToPath(
  new URL('../../../packages/ui-shared/src/testing/fixtures/boards.json', import.meta.url),
);
const COMPLIANCE: ProjectAccess = {
  roles: ['compliance', 'legal', 'dpo'],
  source: 'project_admin',
  jiraAdmin: true,
  canEditIssues: true,
};
const VIEWER: ProjectAccess = { roles: [], source: 'none', jiraAdmin: false, canEditIssues: false };
const PEOPLE = [
  { accountId: 'acc-tomasz', displayName: 'Tomasz Nowak' },
  { accountId: 'acc-daniel', displayName: 'Daniel Byrne' },
  { accountId: 'acc-priya', displayName: 'Priya Varga' },
];

interface Step {
  readonly at: string;
  readonly by: string;
  readonly act: (
    clocks: ReturnType<typeof createClockService>,
    key: string,
    /** Writes evidence another service records, such as a saved and approved notice. */
    record: (change: RecordChange) => Promise<unknown>,
  ) => Promise<unknown>;
}

async function board(options: {
  readonly awarenessAt: string;
  readonly now: string;
  readonly steps?: readonly Step[];
  readonly profile?: boolean | EntityProfile;
  readonly access?: ProjectAccess;
  readonly names?: 'forbidden';
  /** The incident sits in a Done status (F11 soft guard). */
  readonly done?: boolean;
}): Promise<Board> {
  let now = options.awarenessAt;
  let ids = 0;
  let access = COMPLIANCE;
  const incidents = createMemoryIncidentStore();
  const record = async (change: RecordChange) =>
    incidents.append({
      issueId: '10412',
      issueKey: 'INC-412',
      expectedHead: (await incidents.load('10412')).head,
      idempotencyKey: `record-${String((ids += 1))}`,
      requestHash: 'r',
      change,
      actor: 'acc-tomasz',
      at: now,
    });
  const clocks = createClockService({
    jira: fakeJira(
      {
        id: '10412',
        key: 'INC-412',
        projectKey: 'INC',
        createdAt: options.awarenessAt,
        ...(options.done === true && { done: true }),
      },
      options.names ?? PEOPLE,
    ),
    incidents,
    profiles: createMemoryProfileStore(
      options.profile === false
        ? null
        : options.profile === true || options.profile === undefined
          ? DEMO_PROFILE
          : options.profile,
    ),
    access: {
      forProject: () => Promise.resolve(access),
      forSite: () => Promise.resolve({ roles: [], jiraAdmin: access.jiraAdmin }),
      jiraAdmin: () => Promise.resolve(access.jiraAdmin),
      holders: () => Promise.resolve([]),
    },
    regimes: BUILTIN_REGIMES,
    catalogue: createMemoryCatalogueStore(DEMO_CATALOGUE),
    grounds: () => Promise.resolve({ factsHash: '0'.repeat(64), record: null }),
    now: () => now,
    newId: () => `id-${String((ids += 1))}`,
    sha256: (input) => createHash('sha256').update(input).digest('hex'),
    events: createRecordingEvents(),
  });
  for (const step of options.steps ?? []) {
    now = step.at;
    await step.act(
      clocks,
      `00000000-0000-4000-8000-${String((ids += 1)).padStart(12, '0')}`,
      record,
    );
  }
  now = options.now;
  access = options.access ?? COMPLIANCE;
  return clocks.getBoard('INC-412', 'acc-viewer');
}

const decide = (
  regimeId: string,
  outcome: string,
  entityIds: string[],
  at: string,
  by = 'acc-tomasz',
  occurredAt?: string,
): Step => ({
  at,
  by,
  act: (clocks, key) =>
    clocks.recordDecision('INC-412', by, {
      regimeId,
      outcome,
      entityIds,
      rationale: 'Assessed on the incident bridge.',
      ...(occurredAt !== undefined && { occurredAt }),
      idempotencyKey: key,
    }),
});

const NORTHWIND_DECISIONS: readonly Step[] = [
  decide('eu-dora', 'major', ['northwind-payments'], '2026-11-14T01:44:00.000Z'),
  decide('eu-nis2', 'significant', ['northwind-digital'], '2026-11-14T01:50:00.000Z'),
  decide(
    'eu-gdpr',
    'risk',
    ['northwind-payments', 'northwind-digital'],
    '2026-11-14T01:55:00.000Z',
    'acc-daniel',
  ),
  decide('uk-gdpr', 'risk', ['northwind-payments'], '2026-11-14T01:56:00.000Z', 'acc-daniel'),
  {
    at: '2026-11-14T02:05:00.000Z',
    by: 'acc-tomasz',
    act: (clocks, key) =>
      clocks.addManual('INC-412', 'acc-tomasz', {
        label: 'Customer notice · MSA §12.3',
        counterpart: 'Acme Ltd',
        dueAt: '2026-11-15T01:12:00.000Z',
        ownerAccountId: null,
        contractId: 'acme-msa',
        idempotencyKey: key,
      }),
  },
];

async function generate(): Promise<Record<string, Board>> {
  const awarenessAt = '2026-11-14T01:12:00.000Z';
  return {
    fresh: await board({ awarenessAt, now: '2026-11-14T02:00:00.000Z' }),
    decided: await board({
      awarenessAt,
      now: '2026-11-14T04:50:00.000Z',
      steps: NORTHWIND_DECISIONS,
    }),
    overdue: await board({
      awarenessAt,
      now: '2026-11-14T06:30:00.000Z',
      steps: NORTHWIND_DECISIONS,
    }),
    sec: await board({
      awarenessAt: '2026-11-24T14:00:00.000Z',
      now: '2026-11-27T15:00:00.000Z',
      steps: [decide('us-sec-8k', 'material', ['northwind-holdings'], '2026-11-25T15:00:00.000Z')],
    }),
    missingProfile: await board({ awarenessAt, now: '2026-11-14T02:00:00.000Z', profile: false }),
    missedThenDowngraded: await board({
      awarenessAt,
      now: '2026-11-14T08:00:00.000Z',
      steps: [
        decide('eu-dora', 'major', ['northwind-payments'], '2026-11-14T01:44:00.000Z'),
        decide('eu-dora', 'not_major', ['northwind-payments'], '2026-11-14T07:00:00.000Z'),
      ],
    }),
    // A tabletop exercise at 60× (F10): 4 real minutes in, 4 virtual hours in.
    drill: await board({
      awarenessAt,
      now: '2026-11-14T01:16:00.000Z',
      steps: [
        {
          at: awarenessAt,
          by: 'acc-tomasz',
          act: (_clocks, _key, record) =>
            record({
              kind: 'drill_started',
              drill: {
                id: 'drill-1',
                scenario: 'dora-payments-outage',
                compression: 60,
                startedAt: awarenessAt,
                stopsBy: '2026-11-14T02:42:00.000Z',
                entityIds: ['northwind-payments'],
                by: 'acc-tomasz',
              },
            }),
        },
        decide('eu-dora', 'major', ['northwind-payments'], '2026-11-14T01:14:00.000Z'),
      ],
    }),
    namesUnavailable: await board({
      awarenessAt,
      now: '2026-11-14T04:50:00.000Z',
      steps: NORTHWIND_DECISIONS,
      names: 'forbidden',
    }),
    noRegimes: await board({
      awarenessAt,
      now: '2026-11-14T02:00:00.000Z',
      profile: {
        ...DEMO_PROFILE,
        entities: DEMO_PROFILE.entities.map((entity) => ({
          ...entity,
          sectorTags: [],
          jurisdictions: ['XX'],
        })),
      },
    }),
    // DORA's initial notification saved by Tomasz, approved by Priya (Legal)
    // and filed at 05:40 (recorded at 05:52), so the intermediate report runs;
    // the other regimes are as in `decided`.
    submitted: await board({
      awarenessAt,
      now: '2026-11-14T06:10:00.000Z',
      steps: [...NORTHWIND_DECISIONS, APPROVED_NOTICE, fileInitial(true)],
    }),
    // The same notice filed before anyone approved it (F6 A5).
    submittedUnapproved: await board({
      awarenessAt,
      now: '2026-11-14T06:10:00.000Z',
      steps: [...NORTHWIND_DECISIONS, fileInitial(false)],
    }),
    readOnly: await board({
      awarenessAt,
      now: '2026-11-14T04:50:00.000Z',
      steps: NORTHWIND_DECISIONS,
      access: VIEWER,
    }),
    // US regimes (ADR-41): Northwind Holdings also licensed by NYDFS, a HIPAA
    // covered entity and covered by CIRCIA, which awaits its final rule.
    us: await board({
      awarenessAt: '2026-11-24T14:00:00.000Z',
      now: '2026-11-24T16:00:00.000Z',
      profile: US_PROFILE,
    }),
    // NYDFS determined at 09:40 New York time and recorded at 10:00; the
    // extortion payment made at 11:30 and recorded at 13:10 (ADR-41, ADR-42).
    usPayment: await board({
      awarenessAt: '2026-11-24T14:00:00.000Z',
      now: '2026-11-24T19:00:00.000Z',
      profile: US_PROFILE,
      steps: [
        decide(
          'us-nydfs-500',
          'cybersecurity_incident',
          ['northwind-holdings'],
          '2026-11-24T15:00:00.000Z',
          'acc-tomasz',
          '2026-11-24T14:40:00.000Z',
        ),
        decide(
          'us-hipaa',
          'breach',
          ['northwind-holdings'],
          '2026-11-24T15:30:00.000Z',
          'acc-daniel',
        ),
        decide(
          'us-nydfs-500-17c',
          'payment_made',
          ['northwind-holdings'],
          '2026-11-24T18:10:00.000Z',
          'acc-tomasz',
          '2026-11-24T16:30:00.000Z',
        ),
      ],
    }),
    // International regimes (ADR-42), on the golden-test profile: not Northwind's.
    international: await board({
      awarenessAt: '2026-11-17T01:00:00.000Z',
      now: '2026-11-17T01:30:00.000Z',
      profile: INTERNATIONAL,
    }),
    ransomPaid: await board({
      awarenessAt: '2026-11-17T01:00:00.000Z',
      now: '2026-11-20T04:00:00.000Z',
      profile: INTERNATIONAL,
      steps: [
        decide(
          'au-ransomware',
          'payment_made',
          ['harbour-retail'],
          '2026-11-20T03:00:00.000Z',
          'acc-tomasz',
          '2026-11-18T23:00:00.000Z',
        ),
      ],
    }),
    // Moved to Resolved in Jira with DORA filed and the rest still owed (F11).
    resolvedOpen: await board({
      awarenessAt,
      now: '2026-11-14T06:10:00.000Z',
      steps: [...NORTHWIND_DECISIONS, APPROVED_NOTICE, fileInitial(true)],
      done: true,
    }),
  };
}

const INTERNATIONAL = loadProfile(international);
const DORA_INITIAL = 'northwind-payments:eu-dora:initial';
const NOTICE_HASH = 'c'.repeat(64);

/** Version 1 of the DORA initial notification, saved by Tomasz and approved by Priya. */
const APPROVED_NOTICE: Step = {
  at: '2026-11-14T05:20:00.000Z',
  by: 'acc-priya',
  act: async (_clocks, _key, record) => {
    await record({
      kind: 'draft',
      draft: {
        id: 'draft-1',
        obligationKey: DORA_INITIAL,
        version: 1,
        template: { id: 'eu-dora', version: '2026.10', report: 'initial' },
        fields: {},
        contentHash: NOTICE_HASH,
        savedBy: 'acc-tomasz',
        savedAt: '2026-11-14T05:00:00.000Z',
      },
    });
    return record({
      kind: 'draft_approved',
      approval: {
        id: 'approval-1',
        obligationKey: DORA_INITIAL,
        version: 1,
        contentHash: NOTICE_HASH,
        role: 'legal',
        by: 'acc-priya',
        at: '2026-11-14T05:20:00.000Z',
        comment: null,
      },
    });
  },
};

/** DORA's initial notification filed at 05:40 and recorded at 05:52. */
const fileInitial = (approved: boolean): Step => ({
  at: '2026-11-14T05:52:00.000Z',
  by: 'acc-tomasz',
  act: (clocks, key) =>
    clocks.recordSubmission('INC-412', 'acc-tomasz', {
      obligationKey: DORA_INITIAL,
      submittedAt: '2026-11-14T05:40:00.000Z',
      channel: 'portal',
      reference: 'CBI-2026-0412',
      ...(approved
        ? { draft: { version: 1, contentHash: NOTICE_HASH } }
        : {
            withoutApproval: {
              reason: 'Legal could not be reached before the 4-hour deadline.',
            },
          }),
      idempotencyKey: key,
    }),
});

describe('UI board fixtures', () => {
  it('match what the engine and service produce', async () => {
    const generated = `${JSON.stringify(await generate(), null, 2)}\n`;
    if (process.env['UPDATE_UI_FIXTURES'] === '1') writeFileSync(FILE, generated);
    expect(readFileSync(FILE, 'utf8')).toBe(generated);
  });
});
