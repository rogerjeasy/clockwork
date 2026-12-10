import { getProfile } from '@clockwork/shared';
import type { EntityProfile } from '@clockwork/shared/rules';
import { describe, expect, it, vi } from 'vitest';
import type { RecordChange } from '../../domain/evidence/changes';
import { BUILTIN_REGIMES, DEMO_PROFILE } from '../../domain/rules/builtin';
import { RuleError, ValidationError } from '../../platform/errors';
import type { SiteAccess } from '../../ports/access';
import type { IncidentSearchPort, TrackedIncident } from '../../ports/jira';
import { key } from '../../testing/draftFixtures';
import { createMemoryIncidentStore, createMemoryProfileStore } from '../../testing/fakes';
import { fakeUsers } from '../../testing/settingsFakes';
import { createProfileService } from './profileService';

const NOW = '2026-11-14T04:50:00.000Z';
const sha256 = (text: string) => String(text.length).padStart(64, '0');
const incident = (id: number): TrackedIncident => ({
  id: String(id),
  key: `INC-${String(id)}`,
  summary: `Incident ${String(id)}`,
  projectKey: 'INC',
  projectName: 'Incidents',
  createdAt: '2026-11-14T01:12:00.000Z',
  assignee: null,
});
const gdprDecision: RecordChange = {
  kind: 'decision',
  rationale: 'Card data exposed',
  decision: {
    id: 'd-gdpr',
    regimeId: 'eu-gdpr',
    entityIds: ['northwind-payments'],
    kind: 'data_risk',
    outcome: 'risk',
    decidedAt: '2026-11-14T01:44:00.000Z',
    decidedBy: 'acc-dana',
  },
};

function setup(
  options: {
    profile?: EntityProfile | null;
    site?: SiteAccess;
    found?: readonly TrackedIncident[];
    users?: Parameters<typeof fakeUsers>[0];
  } = {},
) {
  const profiles = createMemoryProfileStore(
    options.profile === undefined ? DEMO_PROFILE : options.profile,
    '2026-11-01T09:00:00.000Z',
  );
  const incidents = createMemoryIncidentStore();
  const search: IncidentSearchPort = {
    recentIncidents: vi.fn(() => Promise.resolve(options.found ?? [incident(412)])),
    incidentsByIds: vi.fn(() => Promise.resolve([])),
    project: vi.fn(() => Promise.resolve(null)),
  };
  const service = createProfileService({
    profiles,
    access: { forSite: () => Promise.resolve(options.site ?? { roles: [], jiraAdmin: true }) },
    search,
    incidents,
    jira: fakeUsers(options.users ?? [{ accountId: 'acc-admin', displayName: 'Ana Admin' }]),
    regimes: BUILTIN_REGIMES,
    now: () => NOW,
    sha256,
  });
  const record = (issue: TrackedIncident, change: RecordChange) =>
    incidents.append({
      issueId: issue.id,
      issueKey: issue.key,
      expectedHead: null,
      idempotencyKey: `${issue.id}-1`,
      requestHash: 'r',
      change,
      actor: 'acc-dana',
      at: '2026-11-14T01:44:00.000Z',
    });
  return { service, profiles, record };
}

const payments = DEMO_PROFILE.entities[0];
if (!payments) throw new Error('demo profile has no entities');
const withPayments = (changes: Partial<typeof payments>): EntityProfile => ({
  ...DEMO_PROFILE,
  entities: DEMO_PROFILE.entities.map((e) => (e.id === payments.id ? { ...e, ...changes } : e)),
});
const noGdpr = withPayments({
  sectorTags: payments.sectorTags.filter((tag) => tag !== 'gdpr_controller'),
});

describe('ProfileService.get (F1.1)', () => {
  it('shows a site without a profile, and who may set it up', async () => {
    const view = await setup({ profile: null }).service.get('acc-admin');
    expect(view).toMatchObject({ profile: null, changed: null, readiness: [], canEdit: true });
    expect(view.regimes.map((r) => r.id)).toContain('eu-dora');
  });

  it('shows the profile with what it makes Clockwork do for each entity', async () => {
    const view = await setup().service.get('acc-admin');
    expect(view.changed).toEqual({ version: 0, at: '2026-11-01T09:00:00.000Z', by: null });
    expect(view.readiness[0]).toMatchObject({
      entityId: 'northwind-payments',
      applies: ['eu-dora', 'eu-gdpr', 'uk-gdpr'],
      missing: [],
    });
    expect(view.people).toEqual([]);
  });

  it('lets a Compliance Owner granted through a group edit, and nobody else without a grant (P2)', async () => {
    const compliance = setup({ site: { roles: ['compliance'], jiraAdmin: false } });
    await expect(compliance.service.get('acc-c')).resolves.toMatchObject({ canEdit: true });
    const legal = setup({ site: { roles: ['legal'], jiraAdmin: false } });
    await expect(legal.service.get('acc-l')).resolves.toMatchObject({ canEdit: false });
  });

  it('shows the regulator contacts only to those who may edit the profile: they are personal data', async () => {
    const contact = { name: 'Aoife Byrne', email: 'aoife@example.com', phone: '+353 1 555 0100' };
    const profile = withPayments({
      lei: '529900T8BM49AURSDO55',
      reportingCurrency: 'EUR',
      contacts: { primary: contact },
    });
    const reader = await setup({
      profile,
      site: { roles: ['legal'], jiraAdmin: false },
    }).service.get('acc-l');
    const read = reader.profile?.entities.find((e) => e.id === payments.id);
    expect(read).not.toHaveProperty('contacts');
    // Business identifiers, not personal data: everyone reads them.
    expect(read).toMatchObject({ lei: '529900T8BM49AURSDO55', reportingCurrency: 'EUR' });
    expect(getProfile.output.safeParse(reader).success).toBe(true);

    const editor = await setup({ profile }).service.get('acc-admin');
    expect(editor.profile?.entities.find((e) => e.id === payments.id)?.contacts).toEqual({
      primary: contact,
    });
  });
});

describe('ProfileService.review (F1.1 P7)', () => {
  it('lists a first profile’s entities as added; nothing runs yet, so nothing moves', async () => {
    const review = await setup({ profile: null }).service.review({
      profile: DEMO_PROFILE,
      expectedVersion: 0,
    });
    expect(review.changes).toHaveLength(4);
    expect(review).toMatchObject({ effects: [], truncated: false, reasonRequired: false });
  });

  it('shows the obligations an edit removes from open incidents, and asks why when one has a record', async () => {
    const { service, record } = setup();
    await record(incident(412), gdprDecision);
    const review = await service.review({ profile: noGdpr, expectedVersion: 0 });
    expect(review.changes).toEqual([
      {
        kind: 'entity_changed',
        entityId: 'northwind-payments',
        name: 'Northwind Payments Ltd',
        fields: ['sectorTags'],
      },
    ]);
    expect(review.effects).toContainEqual({
      issueKey: 'INC-412',
      summary: 'Incident 412',
      obligationKey: 'northwind-payments:eu-gdpr:supervisory_authority',
      title: 'GDPR · Supervisory authority notification (Northwind Payments Ltd)',
      kind: 'removed',
      recorded: true,
      from: null,
      to: null,
    });
    expect(review.reasonRequired).toBe(true);
    expect(review.readiness[0]?.applies).toEqual(['eu-dora']);
  });

  it('never warns about or blocks an edit over a drill (ADR-39)', async () => {
    const started = incident(901);
    const stamped = { ...incident(902), drillId: 'drill-2' };
    const { service, record } = setup({ found: [started, stamped] });
    await record(started, {
      kind: 'drill_started',
      drill: {
        id: 'drill-1',
        scenario: 'dora-payments-outage',
        compression: 60,
        startedAt: started.createdAt,
        stopsBy: '2026-11-14T03:00:00.000Z',
        entityIds: null,
        by: 'acc-maya',
      },
    });
    const review = await service.review({ profile: noGdpr, expectedVersion: 0 });
    expect(review.effects).toEqual([]);
    expect(review.reasonRequired).toBe(false);
  });

  it('counts a draft or a submission as a record, as a decision is', async () => {
    const draft: RecordChange = {
      kind: 'draft',
      draft: {
        id: 'v1',
        obligationKey: 'northwind-payments:eu-gdpr:supervisory_authority',
        version: 1,
        template: { id: 'eu-gdpr', version: '2026.10', report: 'notification' },
        fields: {},
        contentHash: 'c'.repeat(64),
        savedBy: 'acc-dana',
        savedAt: '2026-11-14T01:50:00.000Z',
      },
    };
    const drafted = setup();
    await drafted.record(incident(412), draft);
    const review = await drafted.service.review({ profile: noGdpr, expectedVersion: 0 });
    expect(review.effects.filter((e) => e.recorded).map((e) => e.obligationKey)).toEqual([
      'northwind-payments:eu-gdpr:supervisory_authority',
    ]);
    const submitted = setup();
    await submitted.record(incident(412), {
      kind: 'submission',
      submission: {
        id: 's1',
        obligationKey: 'northwind-payments:eu-gdpr:data_subjects',
        submittedAt: '2026-11-14T02:00:00.000Z',
        recordedAt: '2026-11-14T02:01:00.000Z',
        recordedBy: 'acc-dana',
        channel: 'email',
        reference: null,
      },
    });
    const filed = await submitted.service.review({ profile: noGdpr, expectedVersion: 0 });
    expect(filed.effects.filter((e) => e.recorded).map((e) => e.obligationKey)).toEqual([
      'northwind-payments:eu-gdpr:data_subjects',
    ]);
  });

  it('shows a deadline an edit moves: the SEC filing falls due at 17:30 in another zone', async () => {
    const { service, record } = setup();
    await record(incident(412), {
      kind: 'decision',
      rationale: 'Material',
      decision: {
        id: 'd-sec',
        regimeId: 'us-sec-8k',
        entityIds: ['northwind-holdings'],
        kind: 'materiality',
        outcome: 'material',
        decidedAt: '2026-11-14T03:00:00.000Z',
        decidedBy: 'acc-dana',
      },
    });
    const holdings = DEMO_PROFILE.entities.find((e) => e.id === 'northwind-holdings');
    if (!holdings) throw new Error('no holdings');
    const sec = { name: 'SEC', shortName: 'SEC', zone: 'America/Chicago' };
    const review = await service.review({
      profile: {
        ...DEMO_PROFILE,
        entities: DEMO_PROFILE.entities.map((e) =>
          e.id === holdings.id ? { ...e, zone: 'America/Chicago', regulators: { sec } } : e,
        ),
      },
      expectedVersion: 0,
    });
    const moved = review.effects.find((e) => e.kind === 'moved');
    expect(moved).toMatchObject({
      obligationKey: 'northwind-holdings:us-sec-8k:item_1_05',
      recorded: false,
    });
    expect(moved?.from).not.toBe(moved?.to);
    expect(review.reasonRequired).toBe(false);
  });

  it('shows obligations an edit adds, which need no reason', async () => {
    const review = await setup().service.review({
      profile: withPayments({ sectorTags: [...payments.sectorTags, 'nis2_essential'] }),
      expectedVersion: 0,
    });
    // DORA applies instead of NIS2 to a financial entity (Recital 28), so nothing is added.
    expect(review.effects).toEqual([]);
    const subsidiary = await setup().service.review({
      profile: {
        ...DEMO_PROFILE,
        entities: DEMO_PROFILE.entities.map((e) =>
          e.id === 'northwind-holdings'
            ? {
                ...e,
                sectorTags: [...e.sectorTags, 'gdpr_controller'],
                jurisdictions: ['US', 'EU'],
              }
            : e,
        ),
      },
      expectedVersion: 0,
    });
    expect(subsidiary.effects.every((effect) => effect.kind === 'added')).toBe(true);
    expect(subsidiary.effects.length).toBeGreaterThan(0);
    expect(subsidiary.reasonRequired).toBe(false);
  });

  it('refuses to review an edit of a version someone has replaced', async () => {
    await expect(
      setup().service.review({ profile: DEMO_PROFILE, expectedVersion: 4 }),
    ).rejects.toBeInstanceOf(RuleError);
  });

  it('says when it could not look at every incident or list every effect', async () => {
    const found = Array.from({ length: 200 }, (_, i) => incident(1000 + i));
    const review = await setup({ found }).service.review({
      profile: withPayments({ jurisdictions: ['IE'] }),
      expectedVersion: 0,
    });
    expect(review.effects).toHaveLength(200);
    expect(review.truncated).toBe(true);
  });

  it('asks why even when the obligation with a record lies beyond the effects listed', async () => {
    const found = Array.from({ length: 120 }, (_, i) => incident(1000 + i));
    const { service, record } = setup({ found });
    const last = found.at(-1);
    if (!last) throw new Error('no incidents');
    await record(last, gdprDecision);
    const review = await service.review({ profile: noGdpr, expectedVersion: 0 });
    // Two GDPR obligations per incident: the 120th incident's lie past the 200 listed.
    expect(review.effects).toHaveLength(200);
    expect(review.effects.some((effect) => effect.recorded)).toBe(false);
    expect(review.reasonRequired).toBe(true);
  });
});

describe('ProfileService.save (F1.1 P5, P7)', () => {
  it('saves the edit as the next version, recording who and when', async () => {
    const { service, profiles } = setup();
    const renamed = { ...DEMO_PROFILE, name: 'Northwind' };
    const view = await service.save('acc-admin', {
      profile: renamed,
      expectedVersion: 0,
      reason: null,
      idempotencyKey: key(),
    });
    expect(view).toMatchObject({
      profile: renamed,
      changed: { version: 1, at: NOW, by: 'acc-admin' },
      people: [{ accountId: 'acc-admin', displayName: 'Ana Admin' }],
    });
    expect(profiles.saved).toHaveLength(1);
  });

  it('needs a reason to remove an obligation that has a record, and keeps it with the change', async () => {
    const { service, record, profiles } = setup();
    await record(incident(412), gdprDecision);
    const input = { profile: noGdpr, expectedVersion: 0, idempotencyKey: key() };
    await expect(service.save('acc-admin', { ...input, reason: null })).rejects.toThrow(
      /Say why, then save/,
    );
    await service.save('acc-admin', {
      ...input,
      idempotencyKey: key(),
      reason: 'Not a controller',
    });
    expect(profiles.saved[0]?.reason).toBe('Not a controller');
  });

  it('refuses an edit that changes nothing', async () => {
    await expect(
      setup().service.save('acc-admin', {
        profile: DEMO_PROFILE,
        expectedVersion: 0,
        reason: null,
        idempotencyKey: key(),
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('reads without names when Jira will not give them', async () => {
    const { service } = setup({ users: 'forbidden' });
    const view = await service.save('acc-admin', {
      profile: { ...DEMO_PROFILE, name: 'Northwind' },
      expectedVersion: 0,
      reason: null,
      idempotencyKey: key(),
    });
    expect(view.people).toEqual([]);
  });
});

describe('ProfileService.history (F1.1 P5)', () => {
  it('lists each version with who saved it, why, and what changed from the one before', async () => {
    const { service } = setup();
    await service.save('acc-admin', {
      profile: { ...DEMO_PROFILE, name: 'Northwind' },
      expectedVersion: 0,
      reason: null,
      idempotencyKey: key(),
    });
    const history = await service.history();
    expect(history.entries.map((e) => [e.version, e.by, e.changes.length])).toEqual([
      [1, 'acc-admin', 1],
      [0, null, 4],
    ]);
    expect(history.entries[0]?.changes).toEqual([{ kind: 'profile_named', name: 'Northwind' }]);
    expect(history.people).toEqual([{ accountId: 'acc-admin', displayName: 'Ana Admin' }]);
  });

  it('is empty, with no names to find, before any profile exists', async () => {
    await expect(setup({ profile: null }).service.history()).resolves.toEqual({
      entries: [],
      people: [],
    });
  });
});
