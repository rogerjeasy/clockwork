import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { canonicalJson, GENESIS_HASH, nextEvent } from '../../domain/evidence/chain';
import { firedEscalations } from '../../domain/escalation/escalations';
import type { RecordChange } from '../../domain/evidence/changes';
import { IntegrityError, ValidationError } from '../../platform/errors';
import type { SqlClient, SqlParam } from './client';
import { createSqlIncidentStore } from './incidentStore';

const sha256 = (input: string) => createHash('sha256').update(input).digest('hex');

const record = {
  id: 'd1',
  regimeId: 'eu-dora',
  entityIds: ['northwind-payments'],
  kind: 'classification' as const,
  outcome: 'major',
  decidedAt: '2026-11-14T01:44:00.000Z',
  decidedBy: 'acc-tomasz',
};
const decision: RecordChange = {
  kind: 'decision',
  rationale: 'Critical function affected',
  decision: record,
};

/** A SQL client that answers from a script, in order, and records every call. */
function scripted(...answers: unknown[]) {
  const calls: { query: string; params: SqlParam[] }[] = [];
  const next = () => answers.shift();
  const client: SqlClient = {
    select: vi.fn((query: string, ...params: SqlParam[]) => {
      calls.push({ query, params });
      return Promise.resolve(next() as unknown[]);
    }),
    modify: vi.fn((query: string, ...params: SqlParam[]) => {
      calls.push({ query, params });
      return Promise.resolve(next() as { affectedRows: number });
    }),
  };
  return { client, calls };
}

const store = (client: SqlClient) => createSqlIncidentStore({ client, sha256 });
const append = {
  issueId: '10042',
  issueKey: 'INC-412',
  expectedHead: null,
  idempotencyKey: 'k-1',
  requestHash: 'r'.repeat(64),
  change: decision,
  actor: 'acc-tomasz',
  at: '2026-11-14T01:44:00.000Z',
};

describe('SqlIncidentStore.load', () => {
  it('folds the incident’s events, oldest first, and reports the chain head', async () => {
    // BIGINT columns come back as strings (Forge SQL data types).
    const { client, calls } = scripted([
      {
        seq: '1',
        type: 'decision.recorded',
        payload_json: canonicalJson(decision),
        hash: 'a'.repeat(64),
      },
      {
        seq: '2',
        type: 'note.added',
        payload_json: '{"text":"from a later version"}',
        hash: 'b'.repeat(64),
      },
    ]);
    const loaded = await store(client).load('10042');
    expect(loaded.records.decisions).toEqual([record]);
    expect(loaded.head).toEqual({ seq: 2, hash: 'b'.repeat(64) });
    expect(calls[0]).toEqual({
      query:
        'SELECT seq, type, payload_json, hash FROM incident_event WHERE issue_id = ? ORDER BY seq',
      params: ['10042'],
    });
  });

  it('keeps the event time a decision states, the anchor of its clocks (ADR-42)', async () => {
    const paid: RecordChange = {
      kind: 'decision',
      rationale: 'Paid',
      decision: {
        ...record,
        regimeId: 'au-ransomware',
        outcome: 'payment_made',
        occurredAt: '2026-11-13T22:00:00.000Z',
      },
    };
    const { client } = scripted([
      {
        seq: '1',
        type: 'decision.recorded',
        payload_json: canonicalJson(paid),
        hash: 'a'.repeat(64),
      },
    ]);
    const loaded = await store(client).load('10042');
    expect(loaded.records.decisions[0]?.occurredAt).toBe('2026-11-13T22:00:00.000Z');
  });

  it('reports the escalations already recorded, so the tick never chases twice', async () => {
    const escalation = {
      kind: 'escalation',
      obligationKey: 'northwind-payments:eu-dora:initial',
      threshold: 0.75,
      clockId: 'from_classification',
      startedAt: '2026-11-14T01:44:00.000Z',
      dueAt: '2026-11-14T05:44:00.000Z',
      extensionId: null,
      mentioned: ['acc-tomasz'],
    } as const;
    const { client } = scripted([
      {
        seq: '1',
        type: 'clock.escalated',
        payload_json: canonicalJson(escalation),
        hash: 'a'.repeat(64),
      },
    ]);
    const loaded = await store(client).load('10042');
    expect(loaded.escalated).toEqual(firedEscalations([escalation]));
  });

  it('reads a recorded submission back into the incident’s records', async () => {
    const submission = {
      kind: 'submission',
      submission: {
        id: 's1',
        obligationKey: 'northwind-payments:eu-dora:initial',
        submittedAt: '2026-11-14T05:40:00.000Z',
        recordedAt: '2026-11-14T05:52:00.000Z',
        recordedBy: 'acc-tomasz',
        channel: 'portal',
        reference: null,
      },
    } as const;
    const { client } = scripted([
      {
        seq: '1',
        type: 'obligation.submitted',
        payload_json: canonicalJson(submission),
        hash: 'a'.repeat(64),
      },
    ]);
    const loaded = await store(client).load('10042');
    expect(loaded.records.submissions).toEqual([submission.submission]);
  });

  it('reads back the affected services last recorded, and a manual obligation’s contract', async () => {
    const services = {
      kind: 'impact_services',
      services: [{ id: 'auth-gateway', name: 'auth-gateway' }],
      reason: null,
      by: 'acc-tomasz',
      at: '2026-11-14T01:20:00.000Z',
    } as const;
    const manual = {
      kind: 'manual',
      manual: {
        id: 'm1',
        label: 'Customer notice · MSA §12.3',
        counterpart: 'Acme Ltd',
        dueAt: '2026-11-15T01:12:00.000Z',
        ownerAccount: null,
        createdAt: '2026-11-14T01:30:00.000Z',
        createdBy: 'acc-tomasz',
        contractId: 'acme-msa',
      },
    } as const;
    const { client } = scripted([
      {
        seq: '1',
        type: 'impact.services_set',
        payload_json: canonicalJson(services),
        hash: 'a'.repeat(64),
      },
      {
        seq: '2',
        type: 'obligation.added',
        payload_json: canonicalJson(manual),
        hash: 'b'.repeat(64),
      },
    ]);
    const loaded = await store(client).load('10042');
    expect(loaded.affected).toEqual({
      services: services.services,
      by: 'acc-tomasz',
      at: '2026-11-14T01:20:00.000Z',
    });
    expect(loaded.records.manualObligations).toEqual([manual.manual]);
  });

  it('reads back an awareness statement, the anchor every clock then counts from (F13)', async () => {
    const statement = {
      kind: 'awareness',
      statement: {
        id: 'aw-1',
        outcome: 'corrected',
        at: '2026-11-14T00:58:00.000Z',
        previousAt: '2026-11-14T01:12:00.000Z',
        recordedAt: '2026-11-14T01:30:00.000Z',
        recordedBy: 'acc-tomasz',
        reason: 'Maya was paged before the ticket was raised.',
        signals: [
          {
            id: 'comment:20031:0',
            kind: 'stated.time',
            source: 'comment',
            at: '2026-11-14T00:58:00.000Z',
            link: null,
          },
        ],
        seenSignalIds: ['comment:20031:0'],
        unavailableSources: ['alert'],
        signalsHash: 'c'.repeat(64),
      },
    } as const;
    const { client } = scripted([
      {
        seq: '1',
        type: 'awareness.stated',
        payload_json: canonicalJson(statement),
        hash: 'a'.repeat(64),
      },
    ]);
    const loaded = await store(client).load('10042');
    expect(loaded.records.awareness).toEqual(statement.statement);
  });

  it('reads back a drill, its entities and its end (ADR-39)', async () => {
    const started = {
      kind: 'drill_started',
      drill: {
        id: 'drill-1',
        scenario: 'dora-payments-outage',
        compression: 60,
        startedAt: '2026-11-14T01:00:00.000Z',
        stopsBy: '2026-11-14T02:30:00.000Z',
        entityIds: ['northwind-payments'],
        by: 'acc-maya',
      },
    } as const;
    const ended = {
      kind: 'drill_ended',
      end: {
        drillId: 'drill-1',
        reason: 'completed',
        endedAt: '2026-11-14T01:30:00.000Z',
        by: 'system',
      },
    } as const;
    const { client } = scripted([
      {
        seq: '1',
        type: 'drill.started',
        payload_json: canonicalJson(started),
        hash: 'a'.repeat(64),
      },
      { seq: '2', type: 'drill.ended', payload_json: canonicalJson(ended), hash: 'b'.repeat(64) },
    ]);
    const loaded = await store(client).load('10042');
    expect(loaded.records.drill).toEqual({ start: started.drill, end: ended.end });
    expect(loaded.records.entityIds).toEqual(['northwind-payments']);
  });

  it('reads back the facts people entered for the checklist', async () => {
    const fact = {
      kind: 'fact',
      fact: {
        path: 'incident.downtimeHours',
        entityId: 'northwind-payments',
        entry: { kind: 'value', value: 3 },
        note: 'Gateway down 01:10 to 04:15',
        by: 'acc-tomasz',
        at: '2026-11-14T04:20:00.000Z',
      },
    } as const;
    const { client } = scripted([
      { seq: '1', type: 'fact.recorded', payload_json: canonicalJson(fact), hash: 'a'.repeat(64) },
    ]);
    await expect(store(client).load('10042')).resolves.toMatchObject({ facts: [fact.fact] });
  });

  it('keeps a fact this version does not know without reading it, so a renamed fact never breaks an incident', async () => {
    const retired = {
      kind: 'fact',
      fact: {
        path: 'incident.retiredFact',
        entityId: null,
        entry: { kind: 'unknown' },
        note: null,
        by: 'acc-tomasz',
        at: '2026-11-14T04:20:00.000Z',
      },
    };
    const { client } = scripted([
      {
        seq: '1',
        type: 'fact.recorded',
        payload_json: canonicalJson(retired),
        hash: 'a'.repeat(64),
      },
    ]);
    await expect(store(client).load('10042')).resolves.toMatchObject({
      facts: [],
      head: { seq: 1 },
    });
  });

  it('reads back a submission that names the filed version, and keeps an export as evidence only', async () => {
    const submission = {
      kind: 'submission',
      submission: {
        id: 's1',
        obligationKey: 'northwind-payments:eu-dora:initial',
        submittedAt: '2026-11-14T05:40:00.000Z',
        recordedAt: '2026-11-14T05:41:00.000Z',
        recordedBy: 'acc-tomasz',
        channel: 'portal',
        reference: null,
        draft: { version: 2, contentHash: 'b'.repeat(64) },
      },
    } as const;
    const exported = {
      kind: 'draft_exported',
      exported: {
        id: 'e1',
        obligationKey: 'northwind-payments:eu-dora:initial',
        version: 2,
        contentHash: 'b'.repeat(64),
        format: 'json',
        masked: 1,
        by: 'acc-tomasz',
        at: '2026-11-14T05:30:00.000Z',
      },
    } as const;
    const { client } = scripted([
      {
        seq: '1',
        type: 'draft.exported',
        payload_json: canonicalJson(exported),
        hash: 'a'.repeat(64),
      },
      {
        seq: '2',
        type: 'obligation.submitted',
        payload_json: canonicalJson(submission),
        hash: 'c'.repeat(64),
      },
    ]);
    const loaded = await store(client).load('10042');
    expect(loaded.records.submissions).toEqual([submission.submission]);
    expect(loaded.head).toMatchObject({ seq: 2 });
  });

  it('reads back an approval, and a submission filed without one (F6 A5, A10)', async () => {
    const approval = {
      kind: 'draft_approved',
      approval: {
        id: 'a1',
        obligationKey: 'northwind-payments:eu-dora:initial',
        version: 2,
        contentHash: 'b'.repeat(64),
        role: 'legal',
        by: 'acc-priya',
        at: '2026-11-14T02:30:00.000Z',
        comment: 'Checked against the CBI form.',
      },
    } as const;
    const submission = {
      kind: 'submission',
      submission: {
        id: 's1',
        obligationKey: 'northwind-payments:eu-dora:intermediate',
        submittedAt: '2026-11-14T05:40:00.000Z',
        recordedAt: '2026-11-14T05:41:00.000Z',
        recordedBy: 'acc-tomasz',
        channel: 'portal',
        reference: null,
        unapproved: { roles: ['legal'], reason: 'Legal unreachable before the deadline.' },
      },
    } as const;
    const { client } = scripted([
      {
        seq: '1',
        type: 'draft.approved',
        payload_json: canonicalJson(approval),
        hash: 'a'.repeat(64),
      },
      {
        seq: '2',
        type: 'obligation.submitted',
        payload_json: canonicalJson(submission),
        hash: 'c'.repeat(64),
      },
    ]);
    const loaded = await store(client).load('10042');
    expect(loaded.approvals).toEqual([approval.approval]);
    expect(loaded.records.submissions).toEqual([submission.submission]);
  });

  it('reads back a withdrawn approval and a request for approval (F6.2 R1, R4)', async () => {
    const approval = {
      kind: 'draft_approved',
      approval: {
        id: 'a1',
        obligationKey: 'northwind-payments:eu-dora:initial',
        version: 2,
        contentHash: 'b'.repeat(64),
        role: 'legal',
        by: 'acc-priya',
        at: '2026-11-14T02:30:00.000Z',
        comment: null,
      },
    } as const;
    const withdrawn = {
      kind: 'draft_approval_withdrawn',
      withdrawal: {
        id: 'w1',
        approvalId: 'a1',
        obligationKey: 'northwind-payments:eu-dora:initial',
        version: 2,
        role: 'legal',
        by: 'acc-priya',
        at: '2026-11-14T02:40:00.000Z',
        reason: 'Wrong member state.',
      },
    } as const;
    const requested = {
      kind: 'approval_requested',
      request: {
        id: 'r1',
        obligationKey: 'northwind-payments:eu-dora:initial',
        version: 2,
        roles: ['legal'],
        mentioned: ['acc-priya'],
        by: 'acc-tomasz',
        at: '2026-11-14T02:20:00.000Z',
      },
    } as const;
    const { client } = scripted(
      [
        ['approval.requested', requested],
        ['draft.approved', approval],
        ['draft.approval_withdrawn', withdrawn],
        [
          'approval.request_unposted',
          { kind: 'approval_request_unposted', requestId: 'r1', at: '2026-11-14T02:20:05.000Z' },
        ],
      ].map(([type, change], i) => ({
        seq: String(i + 1),
        type,
        payload_json: canonicalJson(change),
        hash: 'a'.repeat(64),
      })),
    );
    const loaded = await store(client).load('10042');
    expect(loaded.approvals).toEqual([]);
    expect(loaded.withdrawals).toEqual([withdrawn.withdrawal]);
    expect(loaded.requests).toEqual([{ ...requested.request, notified: false }]);
  });

  it('keeps the latest regulatory brief posted (ADR-46)', async () => {
    const posted = (id: string) => ({
      kind: 'brief_posted',
      brief: {
        id,
        contentHash: 'c'.repeat(64),
        commentId: null,
        source: 'automation',
        by: 'acc-tomasz',
        at: '2026-11-14T02:20:00.000Z',
      },
    });
    const { client } = scripted(
      [posted('b1'), posted('b2')].map((change, i) => ({
        seq: String(i + 1),
        type: 'brief.posted',
        payload_json: canonicalJson(change),
        hash: 'a'.repeat(64),
      })),
    );
    expect((await store(client).load('10042')).lastBrief?.id).toBe('b2');
  });

  it('says whether the demo seed made the incident, from its chain (F12)', async () => {
    const mark = {
      kind: 'demo_marked',
      demo: {
        story: 'northwind',
        role: 'live',
        requestedBy: 'acc-admin',
        at: '2026-12-05T10:00:00.000Z',
      },
    };
    const { client } = scripted([
      { seq: '1', type: 'demo.marked', payload_json: canonicalJson(mark), hash: 'a'.repeat(64) },
    ]);
    await expect(store(client).load('10042')).resolves.toMatchObject({ demo: true });
    await expect(store(scripted([]).client).load('10042')).resolves.toMatchObject({
      demo: false,
    });
  });

  it('has no affected services until someone records them', async () => {
    await expect(store(scripted([]).client).load('10042')).resolves.toMatchObject({
      affected: null,
    });
  });

  it('has no head for an incident without events', async () => {
    await expect(store(scripted([]).client).load('10042')).resolves.toMatchObject({ head: null });
  });

  it.each([
    [
      'a payload that is not JSON',
      { seq: '1', type: 'decision.recorded', payload_json: '{not json', hash: 'a'.repeat(64) },
    ],
    [
      'a change that does not validate',
      {
        seq: '1',
        type: 'decision.recorded',
        payload_json: '{"kind":"decision"}',
        hash: 'a'.repeat(64),
      },
    ],
    ['a row without the stored shape', { seq: 1 }],
    [
      'a stated event time that is not an instant',
      {
        seq: '1',
        type: 'decision.recorded',
        payload_json: canonicalJson({
          ...decision,
          decision: { ...record, occurredAt: 'yesterday evening' },
        }),
        hash: 'a'.repeat(64),
      },
    ],
  ])('refuses to show records from %s', async (_label, row) => {
    await expect(store(scripted([row]).client).load('10042')).rejects.toBeInstanceOf(
      IntegrityError,
    );
  });
});

describe('SqlIncidentStore.chain', () => {
  const pause: RecordChange = {
    kind: 'pause',
    pause: {
      id: 'p1',
      obligationKey: 'np:eu-dora:initial',
      pausedAt: '2026-11-14T02:00:00.000Z',
      resumedAt: null,
      reason: 'Waiting for the regulator.',
    },
  };
  const first = nextEvent(
    null,
    {
      issueKey: 'INC-412',
      type: 'decision.recorded',
      payload: decision,
      actor: 'acc-tomasz',
      at: '2026-11-14T01:44:00.000Z',
    },
    sha256,
  );
  // Written when the issue had another key: the hash covers the key at the time.
  const second = nextEvent(
    first,
    {
      issueKey: 'OPS-7',
      type: 'clock.paused',
      payload: pause,
      actor: 'system',
      at: '2026-11-14T02:00:00.000Z',
    },
    sha256,
  );
  const row = (event: typeof first) => ({
    seq: String(event.seq),
    issue_key: event.issueKey,
    type: event.type,
    payload_json: canonicalJson(event.payload),
    actor: event.actor,
    at: event.at,
    prev_hash: event.prevHash,
    hash: event.hash,
  });

  it('reads every event exactly as hashed, oldest first, with the change it records', async () => {
    const { client, calls } = scripted([row(first), row(second)]);
    const events = await store(client).chain('10042');
    expect(calls[0]).toEqual({
      query:
        'SELECT seq, issue_key, type, payload_json, actor, at, prev_hash, hash FROM incident_event WHERE issue_id = ? ORDER BY seq',
      params: ['10042'],
    });
    expect(events).toEqual([
      { ...first, change: decision },
      { ...second, change: pause },
    ]);
  });

  it('keeps an event this version does not model, and one it cannot read, without interpreting them', async () => {
    const later = { ...row(first), type: 'note.added', payload_json: '{"text":"later"}' };
    const damaged = { ...row(second), payload_json: '{"kind":"pause"}' };
    const garbled = { ...row(second), seq: '3', payload_json: 'not json' };
    const { client } = scripted([later, damaged, garbled]);
    const events = await store(client).chain('10042');
    expect(events.map((event) => event.change)).toEqual([null, null, null]);
    expect(events[0]?.payload).toEqual({ text: 'later' });
    expect(events[1]?.payload).toEqual({ kind: 'pause' });
    // Its hash can no longer match, which verification reports.
    expect(events[2]?.payload).toEqual({ unreadable: 'not json' });
  });

  it('refuses a row without its place in the chain, and reads a damaged hash for verification to report', async () => {
    const { client } = scripted([{ ...row(first), seq: 'x' }]);
    await expect(store(client).chain('10042')).rejects.toBeInstanceOf(IntegrityError);
    const damaged = scripted([{ ...row(first), hash: 'short' }]);
    await expect(store(damaged.client).chain('10042')).resolves.toMatchObject([{ hash: 'short' }]);
  });
});

describe('SqlIncidentStore.loadMany', () => {
  const row = (issueId: string, seq: number) => ({
    issue_id: issueId,
    seq: String(seq),
    type: 'decision.recorded',
    payload_json: canonicalJson(decision),
    hash: String(seq).repeat(64).slice(0, 64),
  });

  it('reads many incidents in one query, each folded like load, in the order asked', async () => {
    const { client, calls } = scripted([row('10042', 1), row('10042', 2), row('10050', 1)]);
    const [first, second, third] = await store(client).loadMany(['10042', '10050', '10077']);
    expect(first?.records.decisions).toEqual([record, record]);
    expect(first?.head).toEqual({ seq: 2, hash: row('10042', 2).hash });
    expect(second?.records.decisions).toEqual([record]);
    // An incident without events is still answered, with nothing recorded.
    expect(third).toMatchObject({ head: null, records: { decisions: [] } });
    expect(calls).toEqual([
      {
        query:
          'SELECT issue_id, seq, type, payload_json, hash FROM incident_event WHERE issue_id IN (?, ?, ?) ORDER BY issue_id, seq',
        params: ['10042', '10050', '10077'],
      },
    ]);
  });

  it('reads in chunks of 50 incidents, so no answer nears the 4 MiB limit', async () => {
    const ids = Array.from({ length: 120 }, (_, i) => String(10_000 + i));
    const { client, calls } = scripted([], [], []);
    const loaded = await store(client).loadMany(ids);
    expect(calls.map((call) => call.params.length)).toEqual([50, 50, 20]);
    expect(loaded).toHaveLength(120);
  });

  it('asks nothing for no incidents', async () => {
    const { client, calls } = scripted();
    expect(await store(client).loadMany([])).toEqual([]);
    expect(calls).toEqual([]);
  });

  it('refuses a row for an incident it did not ask for', async () => {
    await expect(
      store(scripted([row('99999', 1)]).client).loadMany(['10042']),
    ).rejects.toBeInstanceOf(IntegrityError);
  });
});

describe('SqlIncidentStore.loadReports (F11)', () => {
  const row = (issueId: string, seq: number) => ({
    issue_id: issueId,
    seq: String(seq),
    type: 'decision.recorded',
    payload_json: canonicalJson(decision),
    hash: String(seq).repeat(64).slice(0, 64),
  });
  const REPORT_TYPES = [
    'decision.recorded',
    'clock.paused',
    'clock.resumed',
    'clock.extended',
    'obligation.added',
    'obligation.submitted',
    'draft.approved',
    'draft.approval_withdrawn',
    'approval.requested',
    'approval.request_unposted',
    'drill.started',
    'drill.ended',
    'awareness.stated',
    'fact.recorded',
  ];

  it('reads only the events a report folds, never a saved notice’s text, in the order asked', async () => {
    const { client, calls } = scripted([row('10042', 1), row('10050', 1)]);
    const [first, second, third] = await store(client).loadReports(['10042', '10050', '10077']);
    expect(first?.records.decisions).toEqual([record]);
    expect(second?.records.decisions).toEqual([record]);
    expect(third).toEqual({
      records: expect.objectContaining({ decisions: [] }) as unknown,
      approvals: [],
      requests: [],
      facts: [],
    });
    expect(calls).toEqual([
      {
        query: `SELECT issue_id, seq, type, payload_json, hash FROM incident_event WHERE issue_id IN (?, ?, ?) AND type IN (${REPORT_TYPES.map(() => '?').join(', ')}) ORDER BY issue_id, seq`,
        params: ['10042', '10050', '10077', ...REPORT_TYPES],
      },
    ]);
    expect(calls[0]?.params).not.toContain('draft.saved');
  });

  it('reads in chunks of 50 incidents, and asks nothing for none', async () => {
    const ids = Array.from({ length: 60 }, (_, i) => String(10_000 + i));
    const { client, calls } = scripted([], []);
    await expect(store(client).loadReports(ids)).resolves.toHaveLength(60);
    expect(calls.map((call) => call.params.length - REPORT_TYPES.length)).toEqual([50, 10]);
    expect(await store(scripted().client).loadReports([])).toEqual([]);
  });
});

describe('SqlIncidentStore.activeSince', () => {
  it('lists real incidents with events since an instant, most recently active first', async () => {
    const { client, calls } = scripted([{ issue_id: '10043' }, { issue_id: '10042' }]);
    await expect(store(client).activeSince('2026-05-18T04:50:00.000Z', 500)).resolves.toEqual([
      '10043',
      '10042',
    ]);
    // A drill's events carry its virtual time, hours ahead: left out, they would take the top slots.
    expect(calls[0]).toEqual({
      query:
        'SELECT issue_id, MAX(at) AS last_at FROM incident_event WHERE at >= ? AND issue_id NOT IN (SELECT issue_id FROM incident_event WHERE type = ?) GROUP BY issue_id ORDER BY last_at DESC LIMIT 500',
      params: ['2026-05-18T04:50:00.000Z', 'drill.started'],
    });
  });

  it('accepts only a positive whole number as the limit, since it is written into the query', async () => {
    await expect(
      store(scripted([]).client).activeSince('2026-05-18T04:50:00.000Z', 1.5),
    ).rejects.toBeInstanceOf(RangeError);
  });

  it('refuses a malformed row', async () => {
    await expect(
      store(scripted([{ issue_id: 42 }]).client).activeSince('2026-05-18T04:50:00.000Z', 500),
    ).rejects.toBeInstanceOf(IntegrityError);
  });
});

describe('SqlIncidentStore.findApplied', () => {
  it('finds the issue and request content an idempotency key was used for', async () => {
    const { client, calls } = scripted([{ issue_id: '10042', request_hash: 'r'.repeat(64) }]);
    await expect(store(client).findApplied('k-1')).resolves.toEqual({
      issueId: '10042',
      requestHash: 'r'.repeat(64),
    });
    expect(calls[0]?.query).toBe(
      'SELECT issue_id, request_hash FROM incident_event WHERE idempotency_key = ?',
    );
    await expect(store(scripted([]).client).findApplied('k-1')).resolves.toBeNull();
  });
});

describe('SqlIncidentStore.append', () => {
  it('writes the change as the event right after the expected head, in one INSERT', async () => {
    const { client, calls } = scripted({ affectedRows: 1 });
    await expect(store(client).append(append)).resolves.toBe('appended');
    const expected = nextEvent(
      null,
      {
        issueKey: 'INC-412',
        type: 'decision.recorded',
        payload: decision,
        actor: 'acc-tomasz',
        at: append.at,
      },
      sha256,
    );
    expect(calls[0]?.query).toMatch(/^INSERT IGNORE INTO incident_event/);
    expect(calls[0]?.params).toEqual([
      '10042',
      '1',
      'INC-412',
      'decision.recorded',
      canonicalJson(decision),
      'acc-tomasz',
      append.at,
      GENESIS_HASH,
      expected.hash,
      'k-1',
      'r'.repeat(64),
      1,
    ]);
  });

  it('chains onto the expected head', async () => {
    const { client, calls } = scripted({ affectedRows: 1 });
    await store(client).append({ ...append, expectedHead: { seq: 4, hash: 'b'.repeat(64) } });
    expect(calls[0]?.params[1]).toBe('5');
    expect(calls[0]?.params[7]).toBe('b'.repeat(64));
  });

  it('reports a conflict when another write took that place in the chain', async () => {
    const { client } = scripted({ affectedRows: 0 }, []);
    await expect(store(client).append(append)).resolves.toBe('conflict');
  });

  it('reports a duplicate when the idempotency key is already used', async () => {
    const { client } = scripted({ affectedRows: 0 }, [{ found: 1 }]);
    await expect(store(client).append(append)).resolves.toBe('duplicate');
  });

  it('refuses a value too long for its column rather than letting INSERT IGNORE truncate it', async () => {
    const { client } = scripted();
    await expect(
      store(client).append({ ...append, actor: 'x'.repeat(129) }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(client.modify).not.toHaveBeenCalled();
  });
});
