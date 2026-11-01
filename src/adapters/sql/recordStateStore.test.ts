import { describe, expect, it, vi } from 'vitest';
import { IntegrityError } from '../../platform/errors';
import type { SqlClient, SqlParam } from './client';
import { createSqlRecordStateStore } from './recordStateStore';

const AT = '2026-11-14T06:00:00.000Z';
const SPACE = {
  spaceId: '98305',
  spaceKey: 'CWRR',
  url: null,
  mode: 'roles' as const,
  managedAccess: true,
  readerGroupIds: ['g-compliance'],
};
const PAGE = {
  issueKey: 'INC-412',
  pageId: '131073',
  pageVersion: 3,
  url: 'https://northwind.atlassian.net/wiki/spaces/CWRR/pages/131073',
  syncedSeq: 9,
  syncedAt: AT,
  attached: ['INC-412-eu-dora-initial-v2.pdf'],
  commented: true,
};

function sql(rows: Record<string, unknown> = {}) {
  const calls: { query: string; params: SqlParam[] }[] = [];
  const client: SqlClient = {
    select: vi.fn((query: string, ...params: SqlParam[]) => {
      calls.push({ query, params });
      const row = rows[String(params[0])];
      return Promise.resolve(row === undefined ? [] : [{ doc_json: JSON.stringify(row) }]);
    }),
    modify: vi.fn((query: string, ...params: SqlParam[]) => {
      calls.push({ query, params });
      return Promise.resolve({ affectedRows: 1 });
    }),
  };
  return { store: createSqlRecordStateStore({ client, now: () => AT }), calls };
}

describe('SqlRecordStateStore (F7.3)', () => {
  it('reads nothing before the first sync', async () => {
    const { store } = sql();
    await expect(store.reach()).resolves.toBeNull();
    await expect(store.space()).resolves.toBeNull();
    await expect(store.incident('10412')).resolves.toBeNull();
  });

  it('reads back what was saved, by its id', async () => {
    const { store, calls } = sql({
      reach: { status: 'available', at: AT },
      space: SPACE,
      'incident:10412': PAGE,
    });
    await expect(store.reach()).resolves.toEqual({ status: 'available', at: AT });
    await expect(store.space()).resolves.toEqual(SPACE);
    await expect(store.incident('10412')).resolves.toEqual(PAGE);
    expect(calls[2]).toEqual({
      query: 'SELECT doc_json FROM record_state WHERE id = ?',
      params: ['incident:10412'],
    });
  });

  it('writes each state in one upsert', async () => {
    const { store, calls } = sql();
    await store.saveIncident('10412', PAGE);
    await store.saveSpace(SPACE);
    await store.saveReach({ status: 'unavailable', at: AT });
    expect(calls.map((c) => c.params[0])).toEqual(['incident:10412', 'space', 'reach']);
    expect(calls[0]).toEqual({
      query:
        'INSERT INTO record_state (id, doc_json, updated_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE doc_json = VALUES(doc_json), updated_at = VALUES(updated_at)',
      params: ['incident:10412', JSON.stringify(PAGE), AT],
    });
  });

  it('forgets an incident’s page in one delete', async () => {
    const { store, calls } = sql();
    await store.clearIncident('10412');
    expect(calls).toEqual([
      { query: 'DELETE FROM record_state WHERE id = ?', params: ['incident:10412'] },
    ]);
  });

  it('refuses a row it cannot read', async () => {
    const { store } = sql({ space: { spaceId: 1 } });
    await expect(store.space()).rejects.toBeInstanceOf(IntegrityError);
  });
});
