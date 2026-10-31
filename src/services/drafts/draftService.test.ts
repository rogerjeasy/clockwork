import { createHash } from 'node:crypto';
import type { DraftsView, InputOf } from '@clockwork/shared';
import type { NoticeDocument } from '../../domain/drafts/export';
import { describe, expect, it } from 'vitest';
import type { RecordChange } from '../../domain/evidence/changes';
import {
  BUILTIN_REGIMES,
  BUILTIN_TEMPLATES,
  DEMO_CATALOGUE,
  DEMO_PROFILE,
} from '../../domain/rules/builtin';
import { NotFoundError, PermissionError, RuleError, ValidationError } from '../../platform/errors';
import type { EntityProfile, Template } from '@clockwork/shared/rules';
import type { ProjectAccess } from '../../ports/access';
import {
  createMemoryIncidentStore,
  createMemoryProfileStore,
  createRecordingEvents,
  fakeJira,
  fixedAccess,
} from '../../testing/fakes';
import { createMemoryCatalogueStore, fakeOrganizations } from '../../testing/impactFakes';
import { createDraftService, type DraftServiceDeps } from './draftService';

const ISSUE = {
  id: '10042',
  key: 'INC-412',
  summary: 'Card payments failing at checkout',
  projectKey: 'INC',
  createdAt: '2026-11-14T01:12:00.000Z',
};
const NOW = '2026-11-14T04:50:00.000Z';
const DORA = 'northwind-payments:eu-dora:initial';
const GDPR = 'northwind-payments:eu-gdpr:supervisory_authority';
const COMPLIANCE: ProjectAccess = {
  roles: ['compliance', 'legal'],
  source: 'project_admin',
  jiraAdmin: false,
  canEditIssues: true,
};
const DPO: ProjectAccess = { ...COMPLIANCE, roles: ['dpo'] };
let keys = 0;
const key = () => `00000000-0000-4000-8000-${String((keys += 1)).padStart(12, '0')}`;

const decision = (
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

async function setup(
  access: ProjectAccess = COMPLIANCE,
  options: {
    users?: 'forbidden';
    profile?: EntityProfile | null;
    templates?: readonly Template[];
  } = {},
) {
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
    access: fixedAccess(access),
    regimes: BUILTIN_REGIMES,
    templates: options.templates ?? BUILTIN_TEMPLATES,
    now: () => NOW,
    newId: () => 'draft-1',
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
  return { service, incidents, record, rendered, withTemplates, events };
}

const save = (overrides: Partial<InputOf<'v1.drafts.save'>> = {}): InputOf<'v1.drafts.save'> => ({
  obligationKey: DORA,
  basedOn: null,
  edits: { '2.4': 'Card authorisation failing for EU customers since 01:05.' },
  refill: false,
  idempotencyKey: key(),
  ...overrides,
});

describe('DraftService.get (F5)', () => {
  it('lists the notices the caller may draft, with whether Clockwork has a template', async () => {
    const { service } = await setup();
    const view = await service.get('INC-412', 'acc-tomasz', null);
    const dora = view.obligations.find((o) => o.key === DORA);
    expect(dora).toMatchObject({
      title: 'DORA · Initial notification',
      counterpart: 'CBI',
      hasTemplate: true,
      latestVersion: null,
      entityName: 'Northwind Payments Ltd',
    });
    expect(view.selected).toBeNull();
  });

  it('shows the DPO only the data-risk notices (DESIGN.md §4)', async () => {
    const { service } = await setup(DPO);
    const view = await service.get('INC-412', 'acc-dpo', null);
    expect(view.obligations.length).toBeGreaterThan(0);
    expect(view.obligations.every((o) => o.key.includes(':eu-gdpr:'))).toBe(true);
  });

  it('fills the form from what Clockwork knows, each value with its source', async () => {
    const { service } = await setup();
    const fields = (await service.get('INC-412', 'acc-tomasz', DORA)).selected?.fields ?? [];
    const field = (id: string) => fields.find((f) => f.id === id);
    expect(field('2.1')).toMatchObject({
      value: 'INC-412',
      origin: 'filled',
      sources: [{ path: 'incident.key', label: 'Incident key', supplyAt: 'incident' }],
    });
    expect(field('2.3')).toMatchObject({ value: '2026-11-14T01:44:00.000Z', origin: 'filled' });
    expect(field('1.2')).toMatchObject({ value: 'Northwind Payments Ltd' });
    expect(field('1.4')).toMatchObject({ value: ['payment_institution'] });
    expect(field('2.5')?.value).toContain('critical_services_affected');
    expect(field('2.4')).toMatchObject({ value: null, origin: 'person' });
    // Only Northwind Payments' own services: card-vault belongs to another entity (F2 D15).
    expect(field('2.4')?.lookAt).toContainEqual(
      expect.objectContaining({ path: 'impact.services', value: ['auth-gateway'] }),
    );
    expect(field('1.3')).toMatchObject({
      origin: 'person',
      guidance: expect.stringContaining('LEI'),
    });
  });

  it('refuses a notice the caller may not draft, and one that does not exist', async () => {
    const { service } = await setup(DPO);
    await expect(service.get('INC-412', 'acc-dpo', DORA)).rejects.toBeInstanceOf(PermissionError);
    await expect(service.get('INC-412', 'acc-dpo', 'nobody:eu-gdpr:x')).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});

describe('DraftService.save (F5 D4, D5)', () => {
  it('records the version as evidence with its content hash, and shows it', async () => {
    const { service, incidents } = await setup();
    const view = await service.save('INC-412', 'acc-tomasz', save());
    expect(view.selected?.version).toMatchObject({
      number: 1,
      savedBy: 'acc-tomasz',
      savedAt: NOW,
    });
    const change = incidents.applied.at(-1)?.change;
    expect(change).toMatchObject({
      kind: 'draft',
      draft: {
        obligationKey: DORA,
        version: 1,
        template: { id: 'eu-dora', version: '2026.10', report: 'initial' },
      },
    });
    if (change?.kind !== 'draft') throw new Error('a draft was saved');
    expect(change.draft.fields['2.4']).toEqual({
      value: 'Card authorisation failing for EU customers since 01:05.',
      origin: 'person',
      sources: [],
    });
    expect(change.draft.contentHash).toBe(view.selected?.version?.contentHash);
  });

  it('answers a repeated save with the current draft, recording it once', async () => {
    const { service, incidents } = await setup();
    const input = save();
    await service.save('INC-412', 'acc-tomasz', input);
    await service.save('INC-412', 'acc-tomasz', input);
    expect(incidents.applied.filter((r) => r.change.kind === 'draft')).toHaveLength(1);
  });

  it('refuses a save based on a version someone has since replaced', async () => {
    const { service } = await setup();
    await service.save('INC-412', 'acc-tomasz', save());
    await expect(service.save('INC-412', 'acc-tomasz', save())).rejects.toBeInstanceOf(RuleError);
  });

  it('refuses a value that does not fit its field', async () => {
    const { service } = await setup();
    await expect(
      service.save('INC-412', 'acc-tomasz', save({ edits: { '2.9': 'perhaps' } })),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('flags a card number in free text before it can leave the incident (D7)', async () => {
    const { service } = await setup();
    const view = await service.save(
      'INC-412',
      'acc-tomasz',
      save({ edits: { '2.4': 'Card 4111 1111 1111 1111 declined' } }),
    );
    expect(view.selected?.fields.find((f) => f.id === '2.4')?.findings).toEqual([
      { kind: 'card', start: 5, end: 24 },
    ]);
  });

  it('says when a filled value has changed since it was saved, and refills on request', async () => {
    const { service, record } = await setup();
    await service.save('INC-412', 'acc-tomasz', save());
    await record({
      kind: 'fact',
      fact: {
        path: 'incident.clientsAffected',
        entityId: 'northwind-payments',
        entry: { kind: 'value', value: 4200 },
        note: null,
        by: 'acc-tomasz',
        at: NOW,
      },
    });
    const intermediate = 'northwind-payments:eu-dora:intermediate';
    const first = await service.save(
      'INC-412',
      'acc-tomasz',
      save({ obligationKey: intermediate, edits: {} }),
    );
    expect(first.selected?.fields.find((f) => f.id === '3.4')?.value).toBe(4200);
    await record({
      kind: 'fact',
      fact: {
        path: 'incident.clientsAffected',
        entityId: 'northwind-payments',
        entry: { kind: 'value', value: 5000 },
        note: null,
        by: 'acc-tomasz',
        at: NOW,
      },
    });
    const reopened = await service.get('INC-412', 'acc-tomasz', intermediate);
    expect(reopened.selected?.fields.find((f) => f.id === '3.4')).toMatchObject({
      value: 4200,
      changedSince: { fresh: 5000 },
    });
    const refilled = await service.save(
      'INC-412',
      'acc-tomasz',
      save({ obligationKey: intermediate, basedOn: 1, edits: {}, refill: true }),
    );
    expect(refilled.selected?.fields.find((f) => f.id === '3.4')).toMatchObject({
      value: 5000,
      changedSince: null,
    });
  });

  it('refuses a save by someone who may not draft this notice', async () => {
    const { service } = await setup(DPO);
    await expect(service.save('INC-412', 'acc-dpo', save())).rejects.toBeInstanceOf(
      PermissionError,
    );
    await expect(
      service.save('INC-412', 'acc-dpo', save({ obligationKey: GDPR, edits: {} })),
    ).resolves.toBeDefined();
  });
});

describe('DraftService.compare', () => {
  it('lists the fields that changed between two versions, with their labels', async () => {
    const { service } = await setup();
    await service.save('INC-412', 'acc-tomasz', save());
    await service.save(
      'INC-412',
      'acc-tomasz',
      save({ basedOn: 1, edits: { '2.4': 'Updated description.' } }),
    );
    const { changes } = await service.compare('INC-412', 'acc-tomasz', {
      obligationKey: DORA,
      from: 1,
      to: 2,
    });
    expect(changes).toEqual([
      {
        fieldId: '2.4',
        label: 'Description of the major ICT-related incident',
        before: 'Card authorisation failing for EU customers since 01:05.',
        after: 'Updated description.',
      },
    ]);
  });

  it('refuses a version that does not exist', async () => {
    const { service } = await setup();
    await expect(
      service.compare('INC-412', 'acc-tomasz', { obligationKey: DORA, from: 1, to: 2 }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('DraftService for other notices', () => {
  const ACCOUNT: ProjectAccess = { ...COMPLIANCE, roles: ['account'] };
  const CONTRACT = {
    kind: 'manual',
    manual: {
      id: 'acme-notice',
      label: 'Customer notice · MSA §12.3',
      counterpart: 'Acme Ltd',
      dueAt: '2026-11-15T01:12:00.000Z',
      ownerAccount: null,
      createdAt: '2026-11-14T02:05:00.000Z',
      createdBy: 'acc-tomasz',
      contractId: 'acme-msa',
    },
  } as const satisfies RecordChange;

  it('drafts a contract notice for the Account Owner, addressed to the customer', async () => {
    const { service, record } = await setup(ACCOUNT);
    await record(CONTRACT);
    const list = await service.get('INC-412', 'acc-amy', null);
    const notice = list.obligations.find((o) => o.title.includes('MSA §12.3'));
    expect(notice).toMatchObject({ counterpart: 'Acme Ltd', entityName: null, hasTemplate: true });
    const view = await service.get('INC-412', 'acc-amy', notice?.key ?? '');
    expect(view.selected?.fields.find((f) => f.id === 'recipient')).toMatchObject({
      value: 'Acme Ltd',
      origin: 'filled',
    });
    expect(list.obligations.every((o) => o.key === notice?.key)).toBe(true);
  });

  it('exports a contract notice addressed to the customer, in UTC, naming the few fields left', async () => {
    const { service, record, rendered } = await setup(ACCOUNT);
    await record(CONTRACT);
    const key = (await service.get('INC-412', 'acc-amy', null)).obligations[0]?.key ?? '';
    const first = await service.save('INC-412', 'acc-amy', save({ obligationKey: key, edits: {} }));
    const missing = (first.selected?.fields ?? []).filter(
      (f) => f.required === 'mandatory' && f.value === null,
    );
    expect(missing.length).toBeGreaterThan(0);
    expect(missing.length).toBeLessThanOrEqual(5);
    await expect(
      service.export('INC-412', 'acc-amy', exporting({ obligationKey: key, version: 1 })),
    ).rejects.toThrow(
      `Complete the required fields to export: ${missing.map((f) => f.id).join(', ')}.`,
    );
    await service.save(
      'INC-412',
      'acc-amy',
      save({ obligationKey: key, basedOn: 1, edits: completing(first) }),
    );
    await service.export(
      'INC-412',
      'acc-amy',
      exporting({ obligationKey: key, version: 2, format: 'pdf' }),
    );
    expect(rendered.at(-1)).toMatchObject({
      counterpart: 'Acme Ltd',
      entityName: null,
      zone: 'UTC',
    });
  });

  it('carries the regulator’s reference of the filed initial notification into the intermediate report', async () => {
    const { service, record } = await setup();
    await record({
      kind: 'submission',
      submission: {
        id: 's1',
        obligationKey: DORA,
        submittedAt: '2026-11-14T04:30:00.000Z',
        recordedAt: '2026-11-14T04:35:00.000Z',
        recordedBy: 'acc-tomasz',
        channel: 'portal',
        reference: 'CBI-2026-0412',
      },
    });
    const view = await service.get(
      'INC-412',
      'acc-tomasz',
      'northwind-payments:eu-dora:intermediate',
    );
    expect(view.selected?.fields.find((f) => f.id === '3.1')).toMatchObject({
      value: 'CBI-2026-0412',
      sources: [expect.objectContaining({ path: 'submission.previous.reference' })],
    });
  });

  it('names the regulator by its profile key when the profile does not set it up', async () => {
    const profile: EntityProfile = {
      ...DEMO_PROFILE,
      entities: DEMO_PROFILE.entities.map((e) =>
        e.id === 'northwind-payments' ? { ...e, regulators: {} } : e,
      ),
    };
    const { service } = await setup(COMPLIANCE, { profile });
    const view = await service.get('INC-412', 'acc-tomasz', DORA);
    expect(view.obligations.find((o) => o.key === DORA)?.counterpart).toBe('dora');
  });

  it('records nothing when a save changes nothing', async () => {
    const { service, incidents } = await setup();
    await service.save('INC-412', 'acc-tomasz', save());
    await service.save('INC-412', 'acc-tomasz', save({ basedOn: 1 }));
    expect(incidents.applied.filter((r) => r.change.kind === 'draft')).toHaveLength(1);
  });

  it('shows the draft when Jira will not share people’s names', async () => {
    const { service } = await setup(COMPLIANCE, { users: 'forbidden' });
    const view = await service.save('INC-412', 'acc-tomasz', save());
    expect(view.people).toEqual([]);
    expect(view.selected?.version?.savedBy).toBe('acc-tomasz');
  });
});

describe('DraftService before setup', () => {
  it('has nothing to draft before an entity profile exists', async () => {
    const { service } = await setup(COMPLIANCE, { profile: null });
    await expect(service.get('INC-412', 'acc-tomasz', null)).resolves.toMatchObject({
      obligations: [],
    });
    await expect(service.get('INC-412', 'acc-tomasz', DORA)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('lists a notice Clockwork has no template for, and says so when it is opened', async () => {
    const { service } = await setup(COMPLIANCE, {
      templates: BUILTIN_TEMPLATES.filter((t) => t.regime !== 'eu-dora'),
    });
    const list = await service.get('INC-412', 'acc-tomasz', null);
    expect(list.obligations.find((o) => o.key === DORA)?.hasTemplate).toBe(false);
    await expect(service.get('INC-412', 'acc-tomasz', DORA)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('DraftService source details (review of F5.1)', () => {
  it('names the ultimate parent undertaking, at the top of the group, in DORA 1.13', async () => {
    const profile: EntityProfile = {
      ...DEMO_PROFILE,
      entities: [
        ...DEMO_PROFILE.entities.map((e) =>
          e.id === 'northwind-holdings' ? { ...e, parentId: 'northwind-group' } : e,
        ),
        {
          ...DEMO_PROFILE.entities[0]!,
          id: 'northwind-group',
          name: 'Northwind Group plc',
          sectorTags: [],
          jurisdictions: ['UK'],
        },
      ],
    };
    const { service } = await setup(COMPLIANCE, { profile });
    const view = await service.get('INC-412', 'acc-tomasz', DORA);
    expect(view.selected?.fields.find((f) => f.id === '1.13')?.value).toBe('Northwind Group plc');
  });

  it('leaves DORA 4.13 to a person, with the amount Clockwork knows in EUR beside it', async () => {
    const { service } = await setup();
    const view = await service.get('INC-412', 'acc-tomasz', 'northwind-payments:eu-dora:final');
    expect(view.selected?.fields.find((f) => f.id === '4.13')).toMatchObject({
      origin: 'person',
      lookAt: [expect.objectContaining({ path: 'fact.incident.economicImpactEur' })],
    });
  });

  it('takes the authority’s reference from the first report that recorded one, for the final report', async () => {
    const { service, record } = await setup();
    const filed = (obligationKey: string, reference: string | null, at: string) =>
      record({
        kind: 'submission',
        submission: {
          id: `s-${obligationKey}`,
          obligationKey,
          submittedAt: at,
          recordedAt: at,
          recordedBy: 'acc-tomasz',
          channel: 'portal',
          reference,
        },
      });
    await filed(DORA, 'CBI-2026-0412', '2026-11-14T04:30:00.000Z');
    await filed('northwind-payments:eu-dora:intermediate', null, '2026-11-16T09:00:00.000Z');
    const view = await service.get('INC-412', 'acc-tomasz', 'northwind-payments:eu-dora:final');
    expect(view.selected?.fields.find((f) => f.id === '3.1')?.value).toBe('CBI-2026-0412');
  });
});

describe('DraftService masking (F5 D7)', () => {
  it('masks what a field flagged, as a new version, keeping the rest of the text', async () => {
    const { service } = await setup();
    await service.save(
      'INC-412',
      'acc-tomasz',
      save({ edits: { '2.4': 'Card 4111 1111 1111 1111 declined' } }),
    );
    const view = await service.save(
      'INC-412',
      'acc-tomasz',
      save({ basedOn: 1, edits: {}, mask: ['2.4'] }),
    );
    expect(view.selected?.fields.find((f) => f.id === '2.4')).toMatchObject({
      value: 'Card [card number removed] declined',
      findings: [],
    });
    expect(view.selected?.version?.number).toBe(2);
  });

  it('refuses to mask a field that is not text', async () => {
    const { service } = await setup();
    await expect(
      service.save('INC-412', 'acc-tomasz', save({ mask: ['2.9'] })),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

/** Edits that give every empty required field a value of its type: a notice ready to export. */
type DraftValueView = NonNullable<DraftsView['selected']>['fields'][number]['value'] & {};

function completing(view: DraftsView): Record<string, DraftValueView> {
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

const exporting = (
  overrides: Partial<InputOf<'v1.drafts.export'>> = {},
): InputOf<'v1.drafts.export'> => ({
  obligationKey: DORA,
  version: 2,
  format: 'json',
  idempotencyKey: key(),
  ...overrides,
});

/** A DORA initial notification saved twice: version 1 incomplete, version 2 complete with a card number in 2.4. */
async function savedNotice(access: ProjectAccess = COMPLIANCE) {
  const ready = await setup(access);
  const first = await ready.service.save(
    'INC-412',
    'acc-tomasz',
    save({ edits: { '2.4': 'Card 4111 1111 1111 1111 declined at checkout' } }),
  );
  await ready.service.save('INC-412', 'acc-tomasz', save({ basedOn: 1, edits: completing(first) }));
  return ready;
}

const decoded = (base64: string): unknown => JSON.parse(Buffer.from(base64, 'base64').toString());

describe('DraftService.export (F5.2 E1–E5)', () => {
  it('hands over the saved version as JSON, flagged details masked, and records who took it', async () => {
    const { service, incidents, events } = await savedNotice();
    const announced = events.sent.length;
    const file = await service.export('INC-412', 'acc-tomasz', exporting());
    // Evidence only: no open panel needs to refetch.
    expect(events.sent).toHaveLength(announced);
    expect(file).toMatchObject({
      filename: 'INC-412-eu-dora-initial-v2.json',
      mediaType: 'application/json',
      masked: 1,
      approximated: false,
    });
    const json = decoded(file.base64);
    expect(json).toMatchObject({
      format: 'clockwork.notice.v1',
      incident: 'INC-412',
      obligation: 'DORA · Initial notification',
      recipient: 'Central Bank of Ireland',
      entity: 'Northwind Payments Ltd',
      version: 2,
      exportedAt: NOW,
    });
    expect(JSON.stringify(json)).not.toContain('4111');
    const change = incidents.applied.at(-1)?.change;
    expect(change).toEqual({
      kind: 'draft_exported',
      exported: {
        id: 'draft-1',
        obligationKey: DORA,
        version: 2,
        contentHash: expect.stringMatching(/^[0-9a-f]{64}$/) as unknown,
        format: 'json',
        masked: 1,
        by: 'acc-tomasz',
        at: NOW,
      },
    });
  });

  it('renders the PDF through the renderer, named for the person who saved it', async () => {
    const { service, rendered } = await savedNotice();
    const file = await service.export('INC-412', 'acc-tomasz', exporting({ format: 'pdf' }));
    expect(file).toMatchObject({
      filename: 'INC-412-eu-dora-initial-v2.pdf',
      mediaType: 'application/pdf',
      base64: Buffer.from([37, 80, 68, 70]).toString('base64'),
      approximated: true,
    });
    expect(rendered.at(-1)).toMatchObject({
      savedByName: 'Tomasz Nowak',
      zone: 'Europe/Dublin',
      version: 2,
    });
  });

  it('answers a repeated export with the file again, recording it once', async () => {
    const { service, incidents } = await savedNotice();
    const input = exporting();
    await service.export('INC-412', 'acc-tomasz', input);
    await service.export('INC-412', 'acc-tomasz', input);
    expect(incidents.applied.filter((r) => r.change.kind === 'draft_exported')).toHaveLength(1);
  });

  it('waits for the required fields, naming them (E4)', async () => {
    const { service } = await savedNotice();
    const refused = service.export('INC-412', 'acc-tomasz', exporting({ version: 1 }));
    await expect(refused).rejects.toBeInstanceOf(RuleError);
    // The first five by the form's order, then how many more.
    await expect(refused).rejects.toThrow(
      /^Complete the required fields to export: 1\.3, 1\.7, [\d., ]+ and \d+ more\.$/,
    );
  });

  it('refuses a version that was never saved, and a notice the caller may not draft', async () => {
    const { service } = await savedNotice();
    await expect(
      service.export('INC-412', 'acc-tomasz', exporting({ version: 9 })),
    ).rejects.toBeInstanceOf(NotFoundError);
    const { service: forDpo } = await setup(DPO);
    await expect(forDpo.export('INC-412', 'acc-dpo', exporting())).rejects.toBeInstanceOf(
      PermissionError,
    );
  });

  it('refuses a version saved on an earlier edition of the form, until a save puts it on the current one', async () => {
    const { withTemplates } = await savedNotice();
    const later = withTemplates(
      BUILTIN_TEMPLATES.map((t) => (t.regime === 'eu-dora' ? { ...t, version: '2026.11' } : t)),
    );
    await expect(later.export('INC-412', 'acc-tomasz', exporting())).rejects.toThrow(
      /earlier edition of the form/,
    );
    const resaved = await later.save(
      'INC-412',
      'acc-tomasz',
      save({ basedOn: 2, edits: {}, refill: true }),
    );
    expect(resaved.selected?.version?.number).toBe(3);
    const file = await later.export('INC-412', 'acc-tomasz', exporting({ version: 3 }));
    expect(decoded(file.base64)).toMatchObject({ template: { version: '2026.11' } });
  });

  it('names the saver by account when Jira will not share names', async () => {
    const blind = await setup(COMPLIANCE, { users: 'forbidden' });
    const first = await blind.service.save('INC-412', 'acc-tomasz', save());
    await blind.service.save(
      'INC-412',
      'acc-tomasz',
      save({ basedOn: 1, edits: completing(first) }),
    );
    await blind.service.export('INC-412', 'acc-tomasz', exporting({ format: 'pdf' }));
    expect(blind.rendered.at(-1)).toMatchObject({ savedByName: 'acc-tomasz' });
  });
});
