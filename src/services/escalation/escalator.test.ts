import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { RecordChange } from '../../domain/evidence/changes';
import { BUILTIN_REGIMES, DEMO_PROFILE } from '../../domain/rules/builtin';
import type { CommentBody } from '../../ports/comments';
import type { TrackedIncident } from '../../ports/jira';
import { segmentText } from '../../testing/comments';
import { createMemoryIncidentStore } from '../../testing/fakes';
import { createEscalator } from './escalator';

const INCIDENT: TrackedIncident = {
  id: '20001',
  key: 'INC-900',
  summary: 'DRILL · Card authorisation failures, EU',
  projectKey: 'INC',
  projectName: 'Incidents',
  createdAt: '2026-11-14T01:00:00.000Z',
  assignee: null,
};
const SINCE = '2026-11-01T00:00:00.000Z';

function setup(refuse = false) {
  const store = createMemoryIncidentStore();
  const posted: CommentBody[] = [];
  const escalator = createEscalator({
    incidents: store,
    comments: {
      addInternal: vi.fn((_issueId: string, body: CommentBody) => {
        if (refuse) return Promise.reject(new Error('Jira refused the comment'));
        posted.push(body);
        return Promise.resolve(null);
      }),
    },
    regimes: BUILTIN_REGIMES,
    sha256: (input: string) => createHash('sha256').update(input).digest('hex'),
  });
  const append = async (change: RecordChange, at: string) => {
    await store.append({
      issueId: INCIDENT.id,
      issueKey: INCIDENT.key,
      expectedHead: (await store.load(INCIDENT.id)).head,
      idempotencyKey: `${change.kind}-${String(store.applied.length)}`,
      requestHash: 'r',
      change,
      actor: 'acc-maya',
      at,
    });
  };
  return { store, posted, escalator, append };
}

const drillStart: RecordChange = {
  kind: 'drill_started',
  drill: {
    id: 'drill-1',
    scenario: 'dora-payments-outage',
    compression: 60,
    startedAt: INCIDENT.createdAt,
    stopsBy: '2026-11-14T02:30:00.000Z',
    entityIds: ['northwind-payments'],
    by: 'acc-maya',
  },
};

describe('escalator on a drill’s timeline (ADR-39)', () => {
  it('chases at virtual time and says the comment is a drill', async () => {
    const { escalator, append, store, posted } = setup();
    await append(drillStart, INCIDENT.createdAt);
    // Thirteen real minutes at 60× are thirteen virtual hours: past half of DORA's 24 h backstop,
    // and the decision is still needed.
    const count = await escalator.escalate(
      INCIDENT,
      DEMO_PROFILE,
      SINCE,
      '2026-11-14T01:13:00.000Z',
      'drill',
    );
    expect(count).toBeGreaterThan(0);
    const escalation = store.applied.find((request) => request.change.kind === 'escalation');
    expect(escalation?.at).toBe('2026-11-14T14:00:00.000Z');
    const text = posted[0]?.map((paragraph) => paragraph.map(segmentText).join('')) ?? [];
    expect(text[0]).toBe(
      'DRILL: this incident is a Clockwork tabletop exercise. Nothing is owed to anyone. Times are on the drill’s virtual clock.',
    );
  });

  it('leaves a real incident to the tick, and a drill to the drill queue', async () => {
    const real = setup();
    await expect(
      real.escalator.escalate(INCIDENT, DEMO_PROFILE, SINCE, '2026-11-14T20:00:00.000Z', 'drill'),
    ).resolves.toBe(0);
    const drill = setup();
    await drill.append(drillStart, INCIDENT.createdAt);
    await expect(
      drill.escalator.escalate(INCIDENT, DEMO_PROFILE, SINCE, '2026-11-14T01:06:00.000Z', 'real'),
    ).resolves.toBe(0);
    expect(real.posted).toEqual([]);
    expect(drill.posted).toEqual([]);
  });
});

describe('escalator when Jira refuses the comment', () => {
  it('records that the reminder was not posted, so the evidence never claims a chase', async () => {
    const { escalator, append, store } = setup(true);
    await append(drillStart, INCIDENT.createdAt);
    await expect(
      escalator.escalate(INCIDENT, DEMO_PROFILE, SINCE, '2026-11-14T01:13:00.000Z', 'drill'),
    ).rejects.toThrow('Jira refused the comment');
    const recorded = store.applied.filter((request) => request.change.kind === 'escalation');
    const unposted = store.applied.find((request) => request.change.kind === 'escalation_unposted');
    expect(recorded.length).toBeGreaterThan(0);
    expect(unposted?.change).toEqual({
      kind: 'escalation_unposted',
      escalations: recorded.map((request) =>
        request.change.kind === 'escalation'
          ? { obligationKey: request.change.obligationKey, threshold: request.change.threshold }
          : null,
      ),
    });
    expect(unposted?.at).toBe(recorded.at(-1)?.at);
  });
});

describe('escalator recording an unposted reminder', () => {
  it('records it on a fresh head when another change landed first', async () => {
    const { escalator, append, store } = setup(true);
    await append(drillStart, INCIDENT.createdAt);
    const real = store.append.bind(store);
    let raced = false;
    vi.spyOn(store, 'append').mockImplementation(async (request) => {
      if (request.change.kind === 'escalation_unposted' && !raced) {
        raced = true;
        return 'conflict';
      }
      return real(request);
    });
    await expect(
      escalator.escalate(INCIDENT, DEMO_PROFILE, SINCE, '2026-11-14T01:13:00.000Z', 'drill'),
    ).rejects.toThrow('Jira refused the comment');
    expect(raced).toBe(true);
    expect(store.applied.some((r) => r.change.kind === 'escalation_unposted')).toBe(true);
  });

  it('still reports Jira’s refusal when recording it fails too', async () => {
    const { escalator, append, store } = setup(true);
    await append(drillStart, INCIDENT.createdAt);
    const real = store.append.bind(store);
    vi.spyOn(store, 'append').mockImplementation((request) =>
      request.change.kind === 'escalation_unposted'
        ? Promise.reject(new Error('database unavailable'))
        : real(request),
    );
    await expect(
      escalator.escalate(INCIDENT, DEMO_PROFILE, SINCE, '2026-11-14T01:13:00.000Z', 'drill'),
    ).rejects.toThrow('Jira refused the comment');
  });
});
