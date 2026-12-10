// The incident, people and saves the draft service tests share (F5, F6).
import { createHash } from 'node:crypto';
import type { DraftsView, InputOf } from '@clockwork/shared';
import type { NoticeDocument } from '../domain/drafts/export';
import type { RecordChange } from '../domain/evidence/changes';
import {
  BUILTIN_REGIMES,
  BUILTIN_TEMPLATES,
  DEMO_CATALOGUE,
  DEMO_PROFILE,
} from '../domain/rules/builtin';
import type { EntityProfile, Template } from '@clockwork/shared/rules';
import type { ProjectAccess } from '../ports/access';
import type { CommentBody } from '../ports/comments';
import type { JiraUser } from '../ports/jira';
import {
  createMemoryIncidentStore,
  createMemoryProfileStore,
  createRecordingEvents,
  fakeJira,
  fixedAccess,
} from './fakes';
import { createMemoryCatalogueStore, fakeOrganizations } from './impactFakes';
import { createDraftService, type DraftServiceDeps } from '../services/drafts/draftService';

export const ISSUE = {
  id: '10042',
  key: 'INC-412',
  summary: 'Card payments failing at checkout',
  projectKey: 'INC',
  createdAt: '2026-11-14T01:12:00.000Z',
};
export const NOW = '2026-11-14T04:50:00.000Z';
export const DORA = 'northwind-payments:eu-dora:initial';
export const GDPR = 'northwind-payments:eu-gdpr:supervisory_authority';
export const COMPLIANCE: ProjectAccess = {
  roles: ['compliance', 'legal'],
  source: 'project_admin',
  jiraAdmin: false,
  canEditIssues: true,
};
export const DPO: ProjectAccess = { ...COMPLIANCE, roles: ['dpo'] };
let keys = 0;
export const key = () => `00000000-0000-4000-8000-${String((keys += 1)).padStart(12, '0')}`;

export const decision = (
  regimeId: string,
  outcome: string,
  entityIds: string[],
  kind: 'classification' | 'data_risk',
): RecordChange => ({
  kind: 'decision',
  rationale: 'Assessed on the bridge',
  decision: {
    id: `d-${regimeId}`,
    regimeId,
    entityIds,
    kind,
    outcome,
    decidedAt: '2026-11-14T01:44:00.000Z',
    decidedBy: 'acc-tomasz',
  },
});

export async function setup(
  access: ProjectAccess = COMPLIANCE,
  options: {
    users?: 'forbidden' | readonly JiraUser[];
    profile?: EntityProfile | null;
    templates?: readonly Template[];
    /** Accounts holding the approving roles on the project (F6.2 R2), or how Jira answers. */
    holders?: readonly string[] | (() => Promise<readonly string[]>);
    /** Makes Jira refuse the request's comment. */
    commentsRefused?: boolean;
  } = {},
) {
  const comments: { issueId: string; body: CommentBody }[] = [];
  let ids = 0;
  const incidents = createMemoryIncidentStore();
  const rendered: NoticeDocument[] = [];
  const events = createRecordingEvents();
  const record = async (change: RecordChange) =>
    incidents.append({
      issueId: ISSUE.id,
      issueKey: ISSUE.key,
      expectedHead: (await incidents.load(ISSUE.id)).head,
      idempotencyKey: key(),
      requestHash: 'r',
      change,
      actor: 'acc-tomasz',
      at: '2026-11-14T01:44:00.000Z',
    });
  await record({
    kind: 'impact_services',
    services: [
      { id: 'auth-gateway', name: 'auth-gateway' },
      { id: 'card-vault', name: 'card-vault' },
    ],
    reason: null,
    by: 'acc-tomasz',
    at: '2026-11-14T01:20:00.000Z',
  });
  await record(decision('eu-dora', 'major', ['northwind-payments'], 'classification'));
  await record(decision('eu-gdpr', 'risk', ['northwind-payments'], 'data_risk'));
  const deps: DraftServiceDeps = {
    jira: fakeJira(
      ISSUE,
      options.users ?? [{ accountId: 'acc-tomasz', displayName: 'Tomasz Nowak' }],
    ),
    incidents,
    profiles: createMemoryProfileStore(
      options.profile === undefined ? DEMO_PROFILE : options.profile,
    ),
    catalogue: createMemoryCatalogueStore(DEMO_CATALOGUE),
    organizations: fakeOrganizations([]),
    access: fixedAccess(access, options.holders ?? ['acc-tomasz', 'acc-priya', 'acc-ana']),
    comments: {
      addInternal: (issueId: string, body: CommentBody) => {
        if (options.commentsRefused) return Promise.reject(new Error('Jira refused the comment'));
        comments.push({ issueId, body });
        return Promise.resolve(null);
      },
    },
    regimes: BUILTIN_REGIMES,
    templates: options.templates ?? BUILTIN_TEMPLATES,
    now: () => NOW,
    // Unique, as in production: a test of two concurrent calls tells their records apart.
    newId: () => `draft-${String((ids += 1))}`,
    sha256: (input: string) => createHash('sha256').update(input).digest('hex'),
    events,
    renderer: {
      pdf: (doc: NoticeDocument) => {
        rendered.push(doc);
        return Promise.resolve({ bytes: Uint8Array.from([37, 80, 68, 70]), approximated: true });
      },
    },
  };
  const service = createDraftService(deps);
  /** The same incident read by a deploy that ships other templates. */
  const withTemplates = (templates: readonly Template[]) =>
    createDraftService({ ...deps, templates });
  return { service, deps, incidents, record, rendered, withTemplates, events, comments };
}

export const save = (
  overrides: Partial<InputOf<'v1.drafts.save'>> = {},
): InputOf<'v1.drafts.save'> => ({
  obligationKey: DORA,
  basedOn: null,
  edits: { '2.4': 'Card authorisation failing for EU customers since 01:05.' },
  refill: false,
  idempotencyKey: key(),
  ...overrides,
});

/** Edits that give every empty required field a value of its type: a notice ready to export. */
export type DraftValueView = NonNullable<DraftsView['selected']>['fields'][number]['value'] & {};

export function completing(view: DraftsView): Record<string, DraftValueView> {
  const fields = view.selected?.fields ?? [];
  return Object.fromEntries(
    fields
      .filter((f) => f.required === 'mandatory' && f.value === null)
      .map((f): [string, DraftValueView] => {
        const first = f.choices?.[0]?.code ?? 'other';
        switch (f.type) {
          case 'number':
            return [f.id, 1];
          case 'boolean':
            return [f.id, false];
          case 'choice':
            return [f.id, first];
          case 'multi_choice':
            return [f.id, [first]];
          case 'country_list':
            return [f.id, ['IE']];
          case 'datetime':
            return [f.id, '2026-11-14T02:00:00.000Z'];
          case 'date':
            return [f.id, '2026-11-14'];
          default:
            return [f.id, `Stated for ${f.id}`];
        }
      }),
  );
}

/** A DORA initial notification saved twice: version 1 incomplete, version 2 complete with a card number in 2.4. */
export async function savedNotice(access: ProjectAccess = COMPLIANCE) {
  const ready = await setup(access);
  const first = await ready.service.save(
    'INC-412',
    'acc-tomasz',
    save({ edits: { '2.4': 'Card 4111 1111 1111 1111 declined at checkout' } }),
  );
  await ready.service.save('INC-412', 'acc-tomasz', save({ basedOn: 1, edits: completing(first) }));
  return ready;
}

export const PEOPLE = [
  { accountId: 'acc-tomasz', displayName: 'Tomasz Nowak' },
  { accountId: 'acc-priya', displayName: 'Priya Varga' },
];

/** DORA's initial notification, saved by Tomasz: version 1 incomplete, version 2 complete. */
export async function savedForApproval(
  access: ProjectAccess = COMPLIANCE,
  options: Parameters<typeof setup>[1] = {},
) {
  const ready = await setup(access, { users: PEOPLE, ...options });
  const first = await ready.service.save('INC-412', 'acc-tomasz', save());
  const second = await ready.service.save(
    'INC-412',
    'acc-tomasz',
    save({ basedOn: 1, edits: completing(first) }),
  );
  const hash = second.selected?.version?.contentHash ?? '';
  return { ...ready, hash };
}

/** An approval of DORA's initial notification, version 2, as Legal. */
export const approving = (
  hash: string,
  overrides: Partial<InputOf<'v1.drafts.approve'>> = {},
): InputOf<'v1.drafts.approve'> => ({
  obligationKey: DORA,
  version: 2,
  contentHash: hash,
  role: 'legal',
  attested: true,
  comment: 'Checked against the CBI form.',
  idempotencyKey: key(),
  ...overrides,
});

/**
 * Marks the incident as a drill (ADR-39) at 1× real time, so every time the
 * tests know stays as it is and only the DRILL markers change.
 */
export async function asDrill(incidents: ReturnType<typeof createMemoryIncidentStore>) {
  await incidents.append({
    issueId: ISSUE.id,
    issueKey: ISSUE.key,
    expectedHead: (await incidents.load(ISSUE.id)).head,
    idempotencyKey: 'drill-start',
    requestHash: 'r',
    change: {
      kind: 'drill_started',
      drill: {
        id: 'drill-1',
        scenario: 'dora-payments-outage',
        compression: 1,
        startedAt: ISSUE.createdAt,
        stopsBy: '2026-12-31T00:00:00.000Z',
        entityIds: null,
        by: 'acc-tomasz',
      },
    },
    actor: 'acc-tomasz',
    at: ISSUE.createdAt,
  });
}

/** Marks the incident as the Northwind demo's live incident (F12, ADR-38). */
export async function asDemo(incidents: ReturnType<typeof createMemoryIncidentStore>) {
  await incidents.append({
    issueId: ISSUE.id,
    issueKey: ISSUE.key,
    expectedHead: (await incidents.load(ISSUE.id)).head,
    idempotencyKey: 'demo-mark',
    requestHash: 'r',
    change: {
      kind: 'demo_marked',
      demo: { story: 'northwind', role: 'live', requestedBy: 'acc-tomasz', at: ISSUE.createdAt },
    },
    actor: 'acc-tomasz',
    at: ISSUE.createdAt,
  });
}
