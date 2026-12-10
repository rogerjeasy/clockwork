import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { DraftsView } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import type { RecordChange } from '../../domain/evidence/changes';
import {
  BUILTIN_REGIMES,
  BUILTIN_TEMPLATES,
  DEMO_CATALOGUE,
  DEMO_PROFILE,
} from '../../domain/rules/builtin';
import type { ProjectAccess } from '../../ports/access';
import {
  createMemoryIncidentStore,
  createMemoryProfileStore,
  createRecordingEvents,
  fakeJira,
  fixedAccess,
} from '../../testing/fakes';
import { createMemoryCatalogueStore, fakeOrganizations } from '../../testing/impactFakes';
import { createDraftService } from './draftService';

// The drafts views the UI tests and the preview render, produced by the real
// service, engine and templates: also the golden fill of each template on the
// demo incident. Regenerate with UPDATE_UI_FIXTURES=1 after an intentional change.

const FILE = fileURLToPath(
  new URL('../../../packages/ui-shared/src/testing/fixtures/drafts.json', import.meta.url),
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
const DORA = 'northwind-payments:eu-dora:initial';
const GDPR = 'northwind-payments:eu-gdpr:supervisory_authority';
let keys = 0;
const key = () => `00000000-0000-4000-8000-${String((keys += 1)).padStart(12, '0')}`;

const decision = (
  regimeId: string,
  outcome: string,
  entityIds: string[],
  kind: 'classification' | 'data_risk',
): RecordChange => ({
  kind: 'decision',
  rationale: 'Assessed on the incident bridge.',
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

async function setup(now: string) {
  let clock = '2026-11-14T01:44:00.000Z';
  const incidents = createMemoryIncidentStore();
  const record = async (change: RecordChange) =>
    incidents.append({
      issueId: ISSUE.id,
      issueKey: ISSUE.key,
      expectedHead: (await incidents.load(ISSUE.id)).head,
      idempotencyKey: key(),
      requestHash: 'r',
      change,
      actor: 'acc-tomasz',
      at: clock,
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
  await record({
    kind: 'fact',
    fact: {
      path: 'incident.downtimeHours',
      entityId: 'northwind-payments',
      entry: { kind: 'value', value: 3 },
      note: null,
      by: 'acc-tomasz',
      at: '2026-11-14T01:40:00.000Z',
    },
  });
  await record(decision('eu-dora', 'major', ['northwind-payments'], 'classification'));
  await record(
    decision('eu-gdpr', 'risk', ['northwind-payments', 'northwind-digital'], 'data_risk'),
  );
  const service = createDraftService({
    jira: fakeJira(ISSUE, [
      { accountId: 'acc-tomasz', displayName: 'Tomasz Nowak' },
      { accountId: 'acc-priya', displayName: 'Priya Varga' },
    ]),
    incidents,
    profiles: createMemoryProfileStore(DEMO_PROFILE),
    catalogue: createMemoryCatalogueStore(DEMO_CATALOGUE),
    organizations: fakeOrganizations([]),
    access: fixedAccess(COMPLIANCE, ['acc-tomasz', 'acc-priya']),
    comments: { addInternal: () => Promise.resolve(null) },
    regimes: BUILTIN_REGIMES,
    templates: BUILTIN_TEMPLATES,
    now: () => clock,
    newId: () => `draft-${String(keys)}`,
    sha256: (input: string) => createHash('sha256').update(input).digest('hex'),
    events: createRecordingEvents(),
    // The views never render a file.
    renderer: { pdf: () => Promise.reject(new Error('not rendered here')) },
  });
  const advance = (to: string) => {
    clock = to;
  };
  advance(now);
  return { service, record, advance };
}

async function generate(): Promise<Record<string, DraftsView>> {
  const list = await (
    await setup('2026-11-14T04:50:00.000Z')
  ).service.get('INC-412', 'acc-tomasz', null);
  const fresh = await (
    await setup('2026-11-14T04:50:00.000Z')
  ).service.get('INC-412', 'acc-tomasz', DORA);

  const saving = await setup('2026-11-14T03:00:00.000Z');
  await saving.service.save('INC-412', 'acc-tomasz', {
    obligationKey: DORA,
    basedOn: null,
    edits: {
      '2.4':
        'Card authorisations for EU customers have failed since 01:05 CET. The authorisation gateway rejects requests after a configuration change; the cause is being confirmed.',
      '2.7': 'it_security',
    },
    refill: false,
    idempotencyKey: key(),
  });
  saving.advance('2026-11-14T03:20:00.000Z');
  await saving.service.save('INC-412', 'acc-tomasz', {
    obligationKey: DORA,
    basedOn: 1,
    edits: { '2.10': 'A customer reported card 4111 1111 1111 1111 as declined.' },
    refill: false,
    idempotencyKey: key(),
  });
  // A fact changes after the save: the filled value is marked, not overwritten.
  await saving.record({
    kind: 'fact',
    fact: {
      path: 'incident.clientsAffected',
      entityId: 'northwind-payments',
      entry: { kind: 'value', value: 4200 },
      note: null,
      by: 'acc-tomasz',
      at: '2026-11-14T03:30:00.000Z',
    },
  });
  saving.advance('2026-11-14T04:50:00.000Z');
  const saved = await saving.service.get('INC-412', 'acc-tomasz', DORA);
  const gdpr = await (
    await setup('2026-11-14T04:50:00.000Z')
  ).service.get('INC-412', 'acc-tomasz', GDPR);
  return {
    list,
    fresh,
    saved,
    ready: await ready(),
    gdpr,
    proposed: await proposed(),
    ...(await approvals()),
  };
}

/** F5.3: words the Clockwork agent proposed for the recovery field, one time before awareness. */
async function proposed(): Promise<DraftsView> {
  const proposing = await setup('2026-11-14T04:40:00.000Z');
  await proposing.service.propose('INC-412', 'acc-tomasz', DORA, {
    fieldId: '3.34',
    text: 'The configuration change to the authorisation gateway was rolled back at 05:05 CET; authorisations have succeeded since. The first gateway alert fired at 02:10 CET. Card-vault keys were rotated as a precaution.',
    basis: 'The incident description, the comments of 14 November and the impact on record',
  });
  proposing.advance('2026-11-14T04:50:00.000Z');
  return proposing.service.get('INC-412', 'acc-tomasz', DORA);
}

/**
 * The ready notice as Priya, the Legal Approver, sees it (F6): to review, once
 * approved, and after Tomasz saved a further version that replaced her approval.
 */
async function approvals(): Promise<Record<string, DraftsView>> {
  const { filing, view } = await readyNotice();
  const reviewable = await filing.service.get('INC-412', 'acc-priya', DORA);
  const hash = view.selected?.version?.contentHash ?? '';
  filing.advance('2026-11-14T05:00:00.000Z');
  const approved = await filing.service.approve('INC-412', 'acc-priya', {
    obligationKey: DORA,
    version: 1,
    contentHash: hash,
    role: 'legal',
    attested: true,
    comment: 'Checked against the CBI form.',
    idempotencyKey: key(),
  });
  filing.advance('2026-11-14T05:10:00.000Z');
  await filing.service.save('INC-412', 'acc-tomasz', {
    obligationKey: DORA,
    basedOn: 1,
    edits: { '2.10': 'Recovery completed at 05:05 CET.' },
    refill: false,
    idempotencyKey: key(),
  });
  const replaced = await filing.service.get('INC-412', 'acc-priya', DORA);
  return {
    reviewable,
    approved,
    replaced,
    ...(await requestedAndWithdrawn()),
    ...(await demoWaiver()),
  };
}

/**
 * The ready notice on the demo, as Tomasz, its author, sees it (ADR-52):
 * four-eyes refuses him, the waiver is offered, then he approves with it.
 */
async function demoWaiver(): Promise<Record<string, DraftsView>> {
  const { filing, view } = await readyNotice();
  await filing.record({
    kind: 'demo_marked',
    demo: {
      story: 'northwind',
      role: 'live',
      requestedBy: 'acc-tomasz',
      at: '2026-11-14T01:12:00.000Z',
    },
  });
  const waivable = await filing.service.get('INC-412', 'acc-tomasz', DORA);
  filing.advance('2026-11-14T05:00:00.000Z');
  const waived = await filing.service.approve('INC-412', 'acc-tomasz', {
    obligationKey: DORA,
    version: 1,
    contentHash: view.selected?.version?.contentHash ?? '',
    role: 'legal',
    attested: true,
    comment: null,
    waiveFourEyes: true,
    idempotencyKey: key(),
  });
  return { waivable, waived };
}

/**
 * Tomasz asks Priya to approve the ready notice (F6.2 R2), then Priya, having
 * approved, takes her approval back with a reason (F6.2 R1).
 */
async function requestedAndWithdrawn(): Promise<Record<string, DraftsView>> {
  const { filing, view } = await readyNotice();
  const asked = await filing.service.requestApproval('INC-412', 'acc-tomasz', {
    obligationKey: DORA,
    version: 1,
    idempotencyKey: key(),
  });
  filing.advance('2026-11-14T05:00:00.000Z');
  await filing.service.approve('INC-412', 'acc-priya', {
    obligationKey: DORA,
    version: 1,
    contentHash: view.selected?.version?.contentHash ?? '',
    role: 'legal',
    attested: true,
    comment: null,
    idempotencyKey: key(),
  });
  filing.advance('2026-11-14T05:05:00.000Z');
  const withdrawn = await filing.service.withdrawApproval('INC-412', 'acc-priya', {
    obligationKey: DORA,
    version: 1,
    role: 'legal',
    reason: 'The member states in 2.6 leave out Spain.',
    idempotencyKey: key(),
  });
  return { requested: asked.drafts, withdrawn };
}

/** The DORA initial notification with every required field answered: ready to export and file. */
async function ready(): Promise<DraftsView> {
  return (await readyNotice()).view;
}

async function readyNotice() {
  const filing = await setup('2026-11-14T04:30:00.000Z');
  await filing.service.save('INC-412', 'acc-tomasz', {
    obligationKey: DORA,
    basedOn: null,
    // The entity's LEI, contacts and currency come from the demo profile.
    edits: {
      '2.4':
        'Card authorisations for EU customers have failed since 01:05 CET. The authorisation gateway rejects requests after a configuration change; the change has been rolled back and recovery is under way.',
      '2.7': 'it_security',
      '2.9': true,
    },
    refill: false,
    idempotencyKey: key(),
  });
  filing.advance('2026-11-14T04:50:00.000Z');
  return { filing, view: await filing.service.get('INC-412', 'acc-tomasz', DORA) };
}

describe('UI drafts fixtures', () => {
  it('match what the service, engine and templates produce', async () => {
    const generated = `${JSON.stringify(await generate(), null, 2)}\n`;
    if (process.env['UPDATE_UI_FIXTURES'] === '1') writeFileSync(FILE, generated);
    expect(readFileSync(FILE, 'utf8')).toBe(generated);
  });
});
