import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { RecordChange } from '../../domain/evidence/changes';
import { BUILTIN_REGIMES, DEMO_PROFILE } from '../../domain/rules/builtin';
import type { CommentBody, CommentPort } from '../../ports/comments';
import type { TrackedIncident } from '../../ports/jira';
import { createMemoryIncidentStore, createMemoryProfileStore } from '../../testing/fakes';
import type { JqlSync } from '../jql/jqlSync';
import { createTickService } from './tick';
import { segmentText } from '../../testing/comments';

const INCIDENT: TrackedIncident = {
  id: '10042',
  key: 'INC-412',
  summary: 'Card payments failing at checkout',
  projectKey: 'INC',
  projectName: 'Incidents',
  createdAt: '2026-11-14T01:12:00.000Z',
  assignee: 'acc-priya',
};
const DORA = 'northwind-payments:eu-dora:initial';
const major: RecordChange = {
  kind: 'decision',
  decision: {
    id: 'd1',
    regimeId: 'eu-dora',
    entityIds: ['northwind-payments'],
    kind: 'classification',
    outcome: 'major',
    decidedAt: '2026-11-14T01:44:00.000Z',
    decidedBy: 'acc-tomasz',
  },
  rationale: 'Payments down for all customers',
};

function setup(
  options: {
    incidents?: readonly TrackedIncident[];
    older?: readonly TrackedIncident[];
    profile?: boolean;
    activatedAt?: string;
  } = {},
) {
  let now = '2026-11-14T04:50:00.000Z';
  const store = createMemoryIncidentStore();
  const posted: { issueId: string; body: CommentBody }[] = [];
  const comments: CommentPort = {
    addInternal: vi.fn((issueId: string, body: CommentBody) => {
      posted.push({ issueId, body });
      return Promise.resolve(null);
    }),
  };
  const recentIncidents = vi.fn(() => Promise.resolve(options.incidents ?? [INCIDENT]));
  const incidentsByIds = vi.fn((ids: readonly string[]) =>
    Promise.resolve((options.older ?? []).filter((incident) => ids.includes(incident.id))),
  );
  const jql = { tracked: vi.fn<JqlSync['tracked']>(() => Promise.resolve('written')) };
  const tick = createTickService({
    search: { recentIncidents, incidentsByIds },
    jql,
    incidents: store,
    profiles: createMemoryProfileStore(
      options.profile === false ? null : DEMO_PROFILE,
      options.activatedAt,
    ),
    comments,
    regimes: BUILTIN_REGIMES,
    now: () => now,
    sha256: (input: string) => createHash('sha256').update(input).digest('hex'),
  });
  const decide = async (issue = INCIDENT) => {
    await store.append({
      issueId: issue.id,
      issueKey: issue.key,
      expectedHead: (await store.load(issue.id)).head,
      idempotencyKey: `decide-${issue.id}`,
      requestHash: 'r',
      change: major,
      actor: 'acc-tomasz',
      at: '2026-11-14T01:44:00.000Z',
    });
  };
  const addManual = async (dueAt: string) => {
    await store.append({
      issueId: INCIDENT.id,
      issueKey: INCIDENT.key,
      expectedHead: (await store.load(INCIDENT.id)).head,
      idempotencyKey: 'manual-1',
      requestHash: 'r',
      change: {
        kind: 'manual',
        manual: {
          id: 'm1',
          label: 'Notify Acme Ltd',
          counterpart: 'Acme Ltd',
          dueAt,
          ownerAccount: 'acc-sam',
          createdAt: '2026-11-14T01:50:00.000Z',
          createdBy: 'acc-tomasz',
        },
      },
      actor: 'acc-tomasz',
      at: '2026-11-14T01:50:00.000Z',
    });
  };
  const escalations = () =>
    store.applied.flatMap((request) =>
      request.change.kind === 'escalation' ? [{ ...request, change: request.change }] : [],
    );
  return {
    tick,
    store,
    posted,
    comments,
    jql,
    recentIncidents,
    incidentsByIds,
    decide,
    addManual,
    escalations,
    at: (next: string) => {
      now = next;
    },
  };
}

const text = (body: CommentBody | undefined) =>
  (body ?? []).map((paragraph) => paragraph.map(segmentText).join('')).join('\n');

describe('tick', () => {
  it('looks back 90 days for incidents, at most 500 per run', async () => {
    const { tick, recentIncidents } = setup();
    await tick.run();
    expect(recentIncidents).toHaveBeenCalledWith('2026-08-16T04:50:00.000Z', 500, undefined);
  });

  it('records the escalation as evidence and chases the owner in one internal comment', async () => {
    const { tick, decide, posted, escalations } = setup();
    await decide();
    await expect(tick.run()).resolves.toMatchObject({
      incidents: 1,
      escalated: 1,
      truncated: false,
      failures: [],
    });
    expect(escalations()).toEqual([
      expect.objectContaining({
        issueId: '10042',
        issueKey: 'INC-412',
        actor: 'system',
        at: '2026-11-14T04:50:00.000Z',
        change: {
          kind: 'escalation',
          obligationKey: DORA,
          threshold: 0.75,
          clockId: 'from_classification',
          startedAt: '2026-11-14T01:44:00.000Z',
          dueAt: '2026-11-14T05:44:00.000Z',
          extensionId: null,
          mentioned: ['acc-tomasz'],
        },
      }),
    ]);
    expect(posted).toHaveLength(1);
    expect(posted[0]?.issueId).toBe('10042');
    expect(text(posted[0]?.body)).toContain('Initial notification (Northwind Payments Ltd) to CBI');
    expect(text(posted[0]?.body)).toContain('@acc-tomasz');
  });

  it('says where the notice’s approval stands (F6.2 R7)', async () => {
    const unsaved = setup();
    await unsaved.decide();
    await unsaved.tick.run();
    expect(text(unsaved.posted[0]?.body)).toContain('@acc-tomasz. Notice: not drafted yet.');

    const drafted = setup();
    await drafted.decide();
    const append = async (change: RecordChange) =>
      drafted.store.append({
        issueId: INCIDENT.id,
        issueKey: INCIDENT.key,
        expectedHead: (await drafted.store.load(INCIDENT.id)).head,
        idempotencyKey: `draft-${change.kind}`,
        requestHash: 'r',
        change,
        actor: 'acc-tomasz',
        at: '2026-11-14T04:00:00.000Z',
      });
    await append({
      kind: 'draft',
      draft: {
        id: 'v1',
        obligationKey: DORA,
        version: 1,
        template: { id: 'eu-dora', version: '2026.10', report: 'initial' },
        fields: {},
        contentHash: 'c'.repeat(64),
        savedBy: 'acc-tomasz',
        savedAt: '2026-11-14T04:00:00.000Z',
      },
    });
    await drafted.tick.run();
    expect(text(drafted.posted[0]?.body)).toContain(
      'Notice: version 1, awaiting approval by Legal Approver.',
    );
  });

  it('never chases twice for the same threshold, however often it runs', async () => {
    const { tick, decide, posted } = setup();
    await decide();
    await tick.run();
    await expect(tick.run()).resolves.toMatchObject({ escalated: 0 });
    expect(posted).toHaveLength(1);
  });

  it('chases again when the clock crosses the next threshold', async () => {
    const { tick, decide, posted, at } = setup();
    await decide();
    await tick.run();
    at('2026-11-14T05:30:00.000Z');
    await tick.run();
    expect(posted).toHaveLength(2);
    expect(text(posted[1]?.body)).toContain('90% of the time has passed');
  });

  it('after missing runs, chases once at the current level', async () => {
    const { tick, decide, posted, escalations, at } = setup();
    await decide();
    at('2026-11-14T06:00:00.000Z');
    await tick.run();
    const dora = escalations().filter((request) => request.change.obligationKey === DORA);
    expect(dora.map((request) => request.change.threshold)).toEqual([1]);
    expect(posted).toHaveLength(1);
    expect(text(posted[0]?.body)).toContain('overdue since');
  });

  it('chases the assignee for a clock running before its decision', async () => {
    // GDPR Art. 33 runs 72 h from awareness during the DPO's assessment (ADR-17).
    const { tick, posted, at } = setup();
    at('2026-11-16T14:00:00.000Z');
    await tick.run();
    expect(text(posted[0]?.body)).toMatch(
      /Supervisory authority notification.*Owner: DPO, @acc-priya/,
    );
  });

  it('retries after another writer moved the chain, and still records once', async () => {
    const { tick, decide, store, escalations } = setup();
    await decide();
    store.conflictNext(2);
    await expect(tick.run()).resolves.toMatchObject({ escalated: 1 });
    expect(escalations()).toHaveLength(1);
  });

  it('does not comment for an escalation a concurrent tick already recorded', async () => {
    const { tick, decide, store, posted } = setup();
    await decide();
    const append = store.append.bind(store);
    // The other run records the same escalation between this run's read and write.
    vi.spyOn(store, 'append').mockImplementationOnce(async (request) => {
      await append({ ...request, actor: 'other-tick' });
      return append(request);
    });
    await expect(tick.run()).resolves.toMatchObject({ escalated: 0 });
    expect(posted).toHaveLength(0);
  });

  it('brings each incident’s JQL state up to date, after its escalations (ADR-48)', async () => {
    const { tick, decide, jql, escalations } = setup();
    await decide();
    await tick.run();
    expect(escalations()).toHaveLength(1);
    expect(jql.tracked).toHaveBeenCalledExactlyOnceWith(INCIDENT, DEMO_PROFILE);
  });

  it('does nothing before the entity profile is set up', async () => {
    const { tick, decide, posted, recentIncidents, jql } = setup({ profile: false });
    await decide();
    await expect(tick.run()).resolves.toEqual({
      profile: false,
      incidents: 0,
      escalated: 0,
      truncated: false,
      failures: [],
    });
    expect(recentIncidents).not.toHaveBeenCalled();
    expect(posted).toHaveLength(0);
    expect(jql.tracked).not.toHaveBeenCalled();
  });

  it('reports an incident that fails and carries on with the rest', async () => {
    const other: TrackedIncident = { ...INCIDENT, id: '10043', key: 'INC-413' };
    const { tick, decide, store, posted, jql } = setup({ incidents: [INCIDENT, other] });
    await decide();
    await decide(other);
    const load = store.load.bind(store);
    const broken = new Error('sql down');
    vi.spyOn(store, 'load').mockImplementation((issueId) =>
      issueId === INCIDENT.id ? Promise.reject(broken) : load(issueId),
    );
    const report = await tick.run();
    expect(report.failures).toEqual([{ issueKey: 'INC-412', error: broken }]);
    expect(report.escalated).toBe(1);
    expect(posted.map((comment) => comment.issueId)).toEqual(['10043']);
    // The JQL state of both is still brought up to date (ADR-48).
    expect(jql.tracked.mock.calls.map(([issue]) => issue.key)).toEqual(['INC-412', 'INC-413']);
  });

  it('keeps the evidence when the comment cannot be posted, and reports it', async () => {
    const { tick, decide, comments, escalations } = setup();
    await decide();
    const refused = new Error('403');
    vi.mocked(comments.addInternal).mockRejectedValueOnce(refused);
    const report = await tick.run();
    expect(report.failures).toEqual([{ issueKey: 'INC-412', error: refused }]);
    // Chasing is at most once: a duplicated tick must never chase twice, so a
    // lost comment is reported, not retried; the board still shows the state.
    expect(escalations()).toHaveLength(1);
  });

  it('stays quiet about thresholds that passed before the profile was set up', async () => {
    // Set up at 05:00: DORA's 75 % (04:44) is history, its 90 % (05:20) is news.
    const { tick, decide, posted, at } = setup({ activatedAt: '2026-11-14T05:00:00.000Z' });
    await decide();
    at('2026-11-14T05:10:00.000Z');
    await tick.run();
    expect(posted).toHaveLength(0);
    at('2026-11-14T05:30:00.000Z');
    await tick.run();
    expect(text(posted[0]?.body)).toContain('90% of the time has passed');
  });

  it('still comments for what it recorded when a later step fails', async () => {
    const { tick, decide, addManual, store, posted, at } = setup();
    await decide();
    // Both DORA's initial notification (90 %) and the hand-added one (overdue) need chasing.
    await addManual('2026-11-14T05:00:00.000Z');
    at('2026-11-14T05:30:00.000Z');
    const append = store.append.bind(store);
    let calls = 0;
    const broken = new Error('sql timeout');
    vi.spyOn(store, 'append').mockImplementation((request) => {
      calls += 1;
      return calls === 2 ? Promise.reject(broken) : append(request);
    });
    const report = await tick.run();
    expect(report.failures).toEqual([{ issueKey: 'INC-412', error: broken }]);
    expect(posted).toHaveLength(1);
    expect(posted[0]?.body.length).toBe(2);
  });

  it('gives up on an incident whose chain keeps moving, and tries again next run', async () => {
    const { tick, decide, store, posted } = setup();
    await decide();
    store.conflictNext(1_000);
    await expect(tick.run()).resolves.toMatchObject({ escalated: 0, failures: [] });
    expect(posted).toHaveLength(0);
  });

  it('also watches older incidents that had activity recently, such as a late decision', async () => {
    const old: TrackedIncident = { ...INCIDENT, createdAt: '2026-07-01T09:00:00.000Z' };
    const { tick, decide, posted, incidentsByIds } = setup({ incidents: [], older: [old] });
    await decide(old);
    await expect(tick.run()).resolves.toMatchObject({ incidents: 1 });
    expect(incidentsByIds).toHaveBeenCalledWith(['10042'], undefined);
    expect(posted).toHaveLength(1);
  });

  it('reports when there were more incidents than one run takes', async () => {
    const many = Array.from({ length: 500 }, (_, index) => ({
      ...INCIDENT,
      id: String(20_000 + index),
      key: `INC-${String(1000 + index)}`,
    }));
    const { tick } = setup({ incidents: many });
    await expect(tick.run()).resolves.toMatchObject({ incidents: 500, truncated: true });
  });

  it('never chases an obligation once it is submitted', async () => {
    const { tick, decide, store, posted } = setup();
    await decide();
    await store.append({
      issueId: INCIDENT.id,
      issueKey: INCIDENT.key,
      expectedHead: (await store.load(INCIDENT.id)).head,
      idempotencyKey: 'submit-1',
      requestHash: 'r',
      change: {
        kind: 'submission',
        submission: {
          id: 's1',
          obligationKey: DORA,
          submittedAt: '2026-11-14T03:00:00.000Z',
          recordedAt: '2026-11-14T03:00:00.000Z',
          recordedBy: 'acc-tomasz',
          channel: 'portal',
          reference: null,
        },
      },
      actor: 'acc-tomasz',
      at: '2026-11-14T03:00:00.000Z',
    });
    // 04:50 is past DORA's 75 % mark, but the notice is filed.
    await expect(tick.run()).resolves.toMatchObject({ escalated: 0 });
    expect(posted).toHaveLength(0);
  });

  it('leaves drill incidents to the drill queue, so a real run never moves their time (ADR-39)', async () => {
    const { tick, decide, store, posted } = setup();
    await store.append({
      issueId: INCIDENT.id,
      issueKey: INCIDENT.key,
      expectedHead: null,
      idempotencyKey: 'drill-start',
      requestHash: 'r',
      change: {
        kind: 'drill_started',
        drill: {
          id: 'drill-1',
          scenario: 'dora-payments-outage',
          compression: 60,
          startedAt: INCIDENT.createdAt,
          stopsBy: '2026-11-14T02:42:00.000Z',
          entityIds: null,
          by: 'acc-maya',
        },
      },
      actor: 'acc-maya',
      at: INCIDENT.createdAt,
    });
    await decide();
    await expect(tick.run()).resolves.toMatchObject({ incidents: 1, escalated: 0 });
    expect(posted).toHaveLength(0);
  });

  it('leaves an incident stamped as a drill alone before its drill has started (ADR-39)', async () => {
    const stamped = { ...INCIDENT, drillId: 'drill-1' };
    const { tick, decide, posted } = setup({ incidents: [stamped] });
    await decide();
    await expect(tick.run()).resolves.toMatchObject({ incidents: 1, escalated: 0 });
    expect(posted).toHaveLength(0);
  });
});
