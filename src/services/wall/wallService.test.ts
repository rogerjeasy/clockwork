import { describe, expect, it, vi } from 'vitest';
import type { RecordChange } from '../../domain/evidence/changes';
import { BUILTIN_REGIMES, DEMO_CATALOGUE, DEMO_PROFILE } from '../../domain/rules/builtin';
import type { IncidentProject, IncidentSearchPort, TrackedIncident } from '../../ports/jira';
import { createMemoryIncidentStore, createMemoryProfileStore, fakeJira } from '../../testing/fakes';
import { createMemoryCatalogueStore } from '../../testing/impactFakes';
import { createWallService } from './wallService';

const NOW = '2026-11-14T04:50:00.000Z';
const incident = (id: number, key = `INC-${String(id)}`): TrackedIncident => ({
  id: String(id),
  key,
  summary: `Incident ${String(id)}`,
  projectKey: 'INC',
  projectName: 'Incidents',
  createdAt: '2026-11-14T01:12:00.000Z',
  assignee: null,
});
const PROJECT: IncidentProject = { key: 'INC', name: 'Incidents', hasIncidentTypes: true };

const decision = (outcome: string, regimeId = 'eu-dora'): RecordChange => ({
  kind: 'decision',
  rationale: 'Payments down',
  decision: {
    id: `d-${regimeId}-${outcome}`,
    regimeId,
    entityIds: ['northwind-payments'],
    kind: 'classification',
    outcome,
    decidedAt: '2026-11-14T01:44:00.000Z',
    decidedBy: 'acc-tomasz',
  },
});

function setup(
  options: {
    found?: readonly TrackedIncident[];
    older?: readonly TrackedIncident[];
    profile?: boolean;
    catalogue?: boolean;
    project?: IncidentProject | null;
    users?: 'forbidden';
    now?: string;
  } = {},
) {
  const incidents = createMemoryIncidentStore();
  const found = options.found ?? [incident(10042, 'INC-412')];
  const search: IncidentSearchPort = {
    recentIncidents: vi.fn(() => Promise.resolve(found)),
    incidentsByIds: vi.fn((ids: readonly string[]) =>
      Promise.resolve((options.older ?? []).filter((o) => ids.includes(o.id))),
    ),
    project: vi.fn(() =>
      Promise.resolve(options.project === undefined ? PROJECT : options.project),
    ),
  };
  const loadMany = vi.spyOn(incidents, 'loadMany');
  const service = createWallService({
    search,
    incidents,
    profiles: createMemoryProfileStore(options.profile === false ? null : DEMO_PROFILE),
    catalogue: createMemoryCatalogueStore(options.catalogue === false ? null : DEMO_CATALOGUE),
    jira: fakeJira(
      { id: '1', key: 'INC-1', projectKey: 'INC', createdAt: NOW },
      options.users ?? [{ accountId: 'acc-tomasz', displayName: 'Tomasz Nowak' }],
    ),
    regimes: BUILTIN_REGIMES,
    now: () => options.now ?? NOW,
  });
  const record = (issue: TrackedIncident, change: RecordChange, n = 1) =>
    incidents.append({
      issueId: issue.id,
      issueKey: issue.key,
      expectedHead: n === 1 ? null : { seq: n - 1, hash: `h${String(n - 1)}` },
      idempotencyKey: `${issue.id}-${String(n)}`,
      requestHash: 'r',
      change,
      actor: 'acc-tomasz',
      at: '2026-11-14T01:44:00.000Z',
    });
  return { service, search, incidents, loadMany, record };
}

const dora = (view: Awaited<ReturnType<ReturnType<typeof setup>['service']['get']>>) =>
  view.incidents[0]?.obligations.find((o) => o.key === 'northwind-payments:eu-dora:initial');

describe('WallService.get (F4.4)', () => {
  it('marks a drill by the start on its chain; a label anyone can add marks nothing (ADR-39)', async () => {
    const drill = incident(10050, 'INC-50');
    const labelled = { ...incident(10051, 'INC-51'), labels: ['clockwork-drill'] };
    const { service, record } = setup({ found: [drill, labelled, incident(10042, 'INC-412')] });
    await record(drill, {
      kind: 'drill_started',
      drill: {
        id: 'drill-1',
        scenario: 'dora-payments-outage',
        compression: 60,
        startedAt: drill.createdAt,
        stopsBy: '2026-11-14T06:00:00.000Z',
        entityIds: null,
        by: 'acc-tomasz',
      },
    });
    const view = await service.get(null);
    expect(view.incidents.map((i) => [i.issueKey, i.drill !== undefined])).toEqual([
      ['INC-50', true],
      ['INC-51', false],
      ['INC-412', false],
    ]);
  });

  it('shows each incident Jira found for the caller, with its open obligations', async () => {
    const { service, record } = setup();
    await record(incident(10042, 'INC-412'), decision('major'));
    const view = await service.get(null);
    expect(view).toMatchObject({
      generatedAt: NOW,
      project: null,
      profile: 'ready',
      limit: 200,
      truncated: false,
      degraded: [],
    });
    expect(view.incidents[0]).toMatchObject({
      issueKey: 'INC-412',
      summary: 'Incident 10042',
      project: { key: 'INC', name: 'Incidents' },
      awarenessAt: '2026-11-14T01:12:00.000Z',
    });
    expect(dora(view)).toMatchObject({
      regime: { id: 'eu-dora', shortName: 'DORA' },
      label: 'Initial notification',
      awaitingDecision: false,
      decision: { outcomeLabel: 'Major ICT-related incident', decidedBy: 'acc-tomasz' },
      // 54 minutes left: under two hours is due soon (DESIGN.md §2).
      state: 'due_soon',
      dueAt: '2026-11-14T05:44:00.000Z',
    });
    expect(view.people).toEqual([{ accountId: 'acc-tomasz', displayName: 'Tomasz Nowak' }]);
    expect(view.entities).toContainEqual({
      id: 'northwind-payments',
      name: 'Northwind Payments Ltd',
    });
  });

  it('carries who must approve each notice and how far its approval has come (F6.2 R6)', async () => {
    const { service, record } = setup();
    const issue = incident(10042, 'INC-412');
    await record(issue, decision('major'));
    expect(dora(await service.get(null))).toMatchObject({
      approvals: ['legal'],
      approval: { version: null, approved: [] },
    });
    await record(
      issue,
      {
        kind: 'draft',
        draft: {
          id: 'v1',
          obligationKey: 'northwind-payments:eu-dora:initial',
          version: 1,
          template: { id: 'eu-dora', version: '2026.10', report: 'initial' },
          fields: {},
          contentHash: 'c'.repeat(64),
          savedBy: 'acc-tomasz',
          savedAt: '2026-11-14T04:00:00.000Z',
        },
      },
      2,
    );
    await record(
      issue,
      {
        kind: 'draft_approved',
        approval: {
          id: 'a1',
          obligationKey: 'northwind-payments:eu-dora:initial',
          version: 1,
          contentHash: 'c'.repeat(64),
          role: 'legal',
          by: 'acc-priya',
          at: '2026-11-14T04:30:00.000Z',
          comment: null,
        },
      },
      3,
    );
    expect(dora(await service.get(null))).toMatchObject({
      approval: {
        version: 1,
        approved: [{ role: 'legal', by: 'acc-priya', at: '2026-11-14T04:30:00.000Z' }],
      },
    });
  });

  it('reads evidence only for the incidents Jira returned, so a hidden incident never shows', async () => {
    const hidden = incident(10099, 'SEC-9');
    const { service, record, loadMany } = setup();
    await record(hidden, decision('major'));
    const view = await service.get(null);
    expect(view.incidents.map((i) => i.issueKey)).toEqual(['INC-412']);
    expect(loadMany).toHaveBeenCalledWith(['10042']);
  });

  it('shows undecided clocks that already run, provisional until the decision', async () => {
    const view = await setup().service.get(null);
    expect(dora(view)).toMatchObject({ awaitingDecision: true, state: 'needs_decision' });
  });

  it('leaves out obligations that are not required, and incidents with nothing open', async () => {
    const quiet = incident(10050, 'INC-450');
    const { service, record } = setup({ found: [quiet] });
    for (const [n, regimeId, outcome] of [
      [1, 'eu-dora', 'not_major'],
      [2, 'eu-nis2', 'not_significant'],
      [3, 'eu-gdpr', 'unlikely_risk'],
      [4, 'us-sec-8k', 'not_material'],
      [5, 'uk-gdpr', 'unlikely_risk'],
    ] as const) {
      await record(
        quiet,
        {
          kind: 'decision',
          rationale: 'Not notifiable',
          decision: {
            id: `d${String(n)}`,
            regimeId,
            entityIds:
              regimeId === 'us-sec-8k'
                ? ['northwind-holdings']
                : regimeId === 'eu-nis2'
                  ? ['northwind-digital']
                  : regimeId === 'uk-gdpr'
                    ? ['northwind-payments']
                    : ['northwind-payments', 'northwind-digital'],
            kind:
              regimeId === 'eu-gdpr' || regimeId === 'uk-gdpr'
                ? 'data_risk'
                : regimeId === 'us-sec-8k'
                  ? 'materiality'
                  : 'classification',
            outcome,
            decidedAt: '2026-11-14T01:44:00.000Z',
            decidedBy: 'acc-tomasz',
          },
        },
        n,
      );
    }
    const view = await service.get(null);
    expect(view.incidents).toEqual([]);
  });

  it('says when the cap cut the list short', async () => {
    const many = Array.from({ length: 200 }, (_, i) => incident(20_000 + i));
    const view = await setup({ found: many }).service.get(null);
    expect(view).toMatchObject({ truncated: true, limit: 200 });
  });

  it('also reads older incidents with recent activity, such as a final report still running', async () => {
    const old = { ...incident(10007, 'INC-7'), createdAt: '2026-07-01T09:00:00.000Z' };
    const { service, record, search } = setup({ found: [], older: [old] });
    await record(old, decision('major'));
    const view = await service.get(null);
    expect(view.incidents.map((i) => i.issueKey)).toEqual(['INC-7']);
    // Many more active incidents than one page covers may exist; the store is asked for enough.
    expect(search.incidentsByIds).toHaveBeenCalledWith(['10007'], undefined);
    expect(view.truncated).toBe(false);
  });

  it('leaves out a deadline missed before a downgrade: nobody can act on it any more', async () => {
    // DORA's 05:44 deadline passed unmet, then the incident was downgraded at 07:00.
    const { service, record } = setup({ now: '2026-11-14T08:00:00.000Z' });
    await record(incident(10042, 'INC-412'), decision('major'));
    await record(
      incident(10042, 'INC-412'),
      {
        kind: 'decision',
        rationale: 'Reassessed',
        decision: {
          id: 'd-down',
          regimeId: 'eu-dora',
          entityIds: ['northwind-payments'],
          kind: 'classification',
          outcome: 'not_major',
          decidedAt: '2026-11-14T07:00:00.000Z',
          decidedBy: 'acc-tomasz',
        },
      },
      2,
    );
    const view = await service.get(null);
    expect(view.incidents.flatMap((i) => i.obligations.map((o) => o.regime.id))).not.toContain(
      'eu-dora',
    );
  });

  it('keeps a decision it cannot interpret on the incident’s board, not the wall', async () => {
    const { service, record } = setup();
    // A regime a later version retired, and an outcome this version does not know.
    await record(incident(10042, 'INC-412'), decision('major', 'eu-retired'));
    await record(incident(10042, 'INC-412'), decision('escalated'), 2);
    const view = await service.get(null);
    expect(view.incidents[0]?.decisions).toEqual([
      expect.objectContaining({ regimeId: 'eu-dora', outcomeLabel: 'escalated' }),
    ]);
  });

  it('carries every decision, negative ones too, with its outcome', async () => {
    const { service, record } = setup();
    await record(incident(10042, 'INC-412'), decision('major'));
    await record(
      incident(10042, 'INC-412'),
      {
        kind: 'decision',
        rationale: 'Not material',
        decision: {
          id: 'd-sec',
          regimeId: 'us-sec-8k',
          entityIds: ['northwind-holdings'],
          kind: 'materiality',
          outcome: 'not_material',
          decidedAt: '2026-11-14T02:10:00.000Z',
          decidedBy: 'acc-tomasz',
        },
      },
      2,
    );
    const view = await service.get(null);
    expect(view.incidents[0]?.decisions).toEqual([
      {
        regimeId: 'eu-dora',
        regimeShortName: 'DORA',
        outcomeLabel: 'Major ICT-related incident',
        entityIds: ['northwind-payments'],
        decidedAt: '2026-11-14T01:44:00.000Z',
      },
      {
        regimeId: 'us-sec-8k',
        regimeShortName: 'SEC',
        outcomeLabel: 'Not material',
        entityIds: ['northwind-holdings'],
        decidedAt: '2026-11-14T02:10:00.000Z',
      },
    ]);
  });

  it('has no clocks to show before an entity profile is set up, and says so', async () => {
    const { service, loadMany } = setup({ profile: false });
    const view = await service.get(null);
    expect(view).toMatchObject({ profile: 'missing', incidents: [] });
    expect(view.readiness).toContainEqual({ item: 'profile', ok: false });
    expect(loadMany).not.toHaveBeenCalled();
  });

  it('on a project page, searches only that project and checks its setup', async () => {
    const { service, search } = setup({
      catalogue: false,
      project: { ...PROJECT, hasIncidentTypes: false },
    });
    const view = await service.get('INC');
    expect(search.recentIncidents).toHaveBeenCalledWith(expect.any(String), 200, 'INC');
    expect(view.project).toEqual({ key: 'INC', name: 'Incidents' });
    expect(view.readiness).toEqual([
      { item: 'profile', ok: true },
      { item: 'catalogue', ok: false },
      { item: 'issue_types', ok: false },
    ]);
  });

  it('refuses a project page for a project the caller cannot see', async () => {
    await expect(setup({ project: null }).service.get('INC')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('still shows the wall when names cannot be read, and says so', async () => {
    const { service, record } = setup({ users: 'forbidden' });
    await record(incident(10042, 'INC-412'), decision('major'));
    const view = await service.get(null);
    expect(view).toMatchObject({ people: [], degraded: ['people'] });
    expect(dora(view)).toBeDefined();
  });
});

describe('WallService.get for drills (F10, ADR-39)', () => {
  it('marks a drill and runs its clocks on its own virtual time, leaving real incidents on real time', async () => {
    const drillIssue = { ...incident(20001, 'INC-900'), createdAt: '2026-11-14T04:30:00.000Z' };
    const real = incident(10042, 'INC-412');
    const { service, record } = setup({ found: [drillIssue, real] });
    await record(drillIssue, {
      kind: 'drill_started',
      drill: {
        id: 'drill-1',
        scenario: 'dora-payments-outage',
        compression: 60,
        startedAt: drillIssue.createdAt,
        stopsBy: '2026-11-14T06:00:00.000Z',
        entityIds: ['northwind-payments'],
        by: 'acc-tomasz',
      },
    });
    const view = await service.get(null);
    const drill = view.incidents.find((i) => i.issueKey === 'INC-900');
    const other = view.incidents.find((i) => i.issueKey === 'INC-412');
    expect(drill?.drill).toMatchObject({ id: 'drill-1', compression: 60, ended: false });
    expect(other?.drill).toBeUndefined();
    // 20 real minutes at 60× is 20 virtual hours: DORA's 24 h backstop is due 4 hours on.
    const backstop = drill?.obligations.find((o) => o.key === 'northwind-payments:eu-dora:initial');
    expect(backstop?.dueAt).toBe('2026-11-15T04:30:00.000Z');
    expect(new Set(drill?.obligations.map((o) => o.entityId))).toEqual(
      new Set(['northwind-payments']),
    );
  });

  it('shows no incident stamped as a drill until its drill has started', async () => {
    const stamped = { ...incident(20001, 'INC-900'), drillId: 'drill-1' };
    const real = incident(10042, 'INC-412');
    const { service } = setup({ found: [stamped, real] });
    const view = await service.get(null);
    expect(view.incidents.map((i) => i.issueKey)).toEqual(['INC-412']);
  });
});
