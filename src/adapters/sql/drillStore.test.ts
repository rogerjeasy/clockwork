import { describe, expect, it, vi } from 'vitest';
import { IntegrityError } from '../../platform/errors';
import type { SqlClient, SqlParam } from './client';
import { createSqlDrillStore } from './drillStore';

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
  return { store: createSqlDrillStore({ client }), calls };
}

const doc = {
  scenario: 'dora-payments-outage',
  projectKey: 'INC',
  entityId: null,
  compression: 60,
  startedBy: 'acc-maya',
  issue: { id: '10100', key: 'INC-900', summary: 'DRILL · Card authorisation failures, EU' },
  run: { startedAt: '2026-11-14T01:00:00.000Z', stopsBy: '2026-11-14T02:30:00.000Z' },
  end: null,
};
const stop = { reason: 'completed', endedAt: '2026-11-14T01:40:00.000Z' } as const;
const report = {
  endedAt: '2026-11-14T05:00:00.000Z',
  obligations: [],
  timeToClassifyMs: null,
  timeToFirstNoticeMs: null,
  approvals: { count: 0, averageMs: null, longestMs: null },
  escalations: [],
};
const row = (overrides: Record<string, unknown> = {}) => ({
  id: 'drill-1',
  status: 'running',
  doc_json: JSON.stringify(doc),
  report_json: null,
  beat: '3',
  beat_at: '2026-11-14T01:01:00.000Z',
  created_at: '2026-11-14T01:00:00.000Z',
  request_hash: 'h'.repeat(64),
  ...overrides,
});
const newDrill = {
  id: 'drill-1',
  scenario: 'dora-payments-outage',
  projectKey: 'INC',
  entityId: null,
  compression: 60,
  startedBy: 'acc-maya',
  createdAt: '2026-11-14T01:00:00.000Z',
  idempotencyKey: 'k-1',
  requestHash: 'h'.repeat(64),
};

describe('SqlDrillStore', () => {
  it('reserves a drill under its idempotency key', async () => {
    const { store, calls } = scripted({ affectedRows: 1 });
    await expect(store.reserve(newDrill)).resolves.toEqual({ outcome: 'reserved' });
    expect(calls[0]?.query).toMatch(/^INSERT IGNORE INTO drill /);
    expect(calls[0]?.params.slice(0, 2)).toEqual(['drill-1', 'starting']);
    expect(JSON.parse(String(calls[0]?.params[2]))).toEqual({ ...doc, issue: null, run: null });
  });

  it('answers with the drill already registered when the key is taken', async () => {
    const { store } = scripted({ affectedRows: 0 }, [row()]);
    await expect(store.reserve(newDrill)).resolves.toEqual({
      outcome: 'exists',
      requestHash: 'h'.repeat(64),
      drill: {
        id: 'drill-1',
        status: 'running',
        ...doc,
        createdAt: '2026-11-14T01:00:00.000Z',
        report: null,
        beat: 3,
        beatAt: '2026-11-14T01:01:00.000Z',
      },
    });
    const missing = scripted({ affectedRows: 0 }, []);
    await expect(missing.store.reserve(newDrill)).rejects.toBeInstanceOf(IntegrityError);
  });

  it('reads a drill with its report, and refuses a damaged row', async () => {
    const { store } = scripted([row({ status: 'ended', report_json: JSON.stringify(report) })]);
    await expect(store.get('drill-1')).resolves.toMatchObject({ status: 'ended', report });
    await expect(scripted([]).store.get('x')).resolves.toBeNull();
    await expect(scripted([row({ doc_json: '{' })]).store.get('x')).rejects.toBeInstanceOf(
      IntegrityError,
    );
  });

  it('lists started drills newest first, and the running ones', async () => {
    const { store, calls } = scripted([row()], [row()]);
    await expect(store.list(50)).resolves.toHaveLength(1);
    expect(calls[0]?.query).toContain(
      "WHERE status <> 'starting' ORDER BY created_at DESC LIMIT 50",
    );
    await expect(store.running()).resolves.toHaveLength(1);
    expect(calls[1]?.query).toContain("WHERE status = 'running'");
  });

  it('attaches the incident, which sets the drill running', async () => {
    const { store, calls } = scripted(
      [row({ status: 'starting', doc_json: JSON.stringify({ ...doc, issue: null, run: null }) })],
      { affectedRows: 1 },
    );
    await store.attachIssue('drill-1', doc.issue, doc.run);
    expect(calls[1]?.query).toBe('UPDATE drill SET doc_json = ?, status = ? WHERE id = ?');
    expect(JSON.parse(String(calls[1]?.params[0]))).toEqual(doc);
    expect(calls[1]?.params.slice(1)).toEqual(['running', 'drill-1']);
    const gone = scripted([]);
    await gone.store.attachIssue('nope', doc.issue, doc.run);
    expect(gone.calls).toHaveLength(1);
  });

  it('claims a beat only after the one before it, while running', async () => {
    const { store, calls } = scripted({ affectedRows: 1 }, { affectedRows: 0 });
    await expect(store.claimBeat('drill-1', 4, '2026-11-14T01:02:00.000Z')).resolves.toBe(true);
    expect(calls[0]?.params).toEqual([4, '2026-11-14T01:02:00.000Z', 'drill-1', 3]);
    await expect(store.claimBeat('drill-1', 4, '2026-11-14T01:02:00.000Z')).resolves.toBe(false);
  });

  it('finishes a drill with how it ended and its report', async () => {
    const { store, calls } = scripted([row()], { affectedRows: 1 });
    await store.finish('drill-1', stop, report);
    expect(calls[1]?.query).toBe(
      "UPDATE drill SET status = 'ended', doc_json = ?, report_json = ? WHERE id = ?",
    );
    expect(JSON.parse(String(calls[1]?.params[0]))).toEqual({ ...doc, end: stop });
    expect(JSON.parse(String(calls[1]?.params[1]))).toEqual(report);
    const gone = scripted([]);
    await gone.store.finish('nope', stop, report);
    expect(gone.calls).toHaveLength(1);
  });
});
