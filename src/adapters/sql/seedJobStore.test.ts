import { describe, expect, it, vi } from 'vitest';
import { beginJob } from '../../domain/seed/job';
import { IntegrityError } from '../../platform/errors';
import type { SqlClient, SqlParam } from './client';
import { createSqlSeedJobStore } from './seedJobStore';

const AT = '2026-12-05T10:00:00.000Z';
const PROJECT = { key: 'INC', name: 'Incidents', id: '10000', issueTypeId: '10004' };
const { job } = beginJob(null, { runId: 'r1', operation: 'seed', by: 'acc', project: PROJECT }, AT);

function sql(row: unknown, affectedRows = 1) {
  const calls: { query: string; params: SqlParam[] }[] = [];
  const client: SqlClient = {
    select: vi.fn((query: string, ...params: SqlParam[]) => {
      calls.push({ query, params });
      return Promise.resolve(row === undefined ? [] : [row]);
    }),
    modify: vi.fn((query: string, ...params: SqlParam[]) => {
      calls.push({ query, params });
      return Promise.resolve({ affectedRows });
    }),
  };
  return { store: createSqlSeedJobStore({ client, now: () => AT }), calls };
}

describe('SqlSeedJobStore (F12)', () => {
  it('reads nothing before the demo was ever asked for', async () => {
    await expect(sql(undefined).store.current()).resolves.toBeNull();
  });

  it('reads the job back with its version', async () => {
    const { store } = sql({ doc_json: JSON.stringify(job), version: '3' });
    await expect(store.current()).resolves.toEqual({ job, version: 3 });
  });

  it('creates the row once, then updates only the version it read', async () => {
    const first = sql(undefined);
    await expect(first.store.save(job, 0)).resolves.toBe('saved');
    expect(first.calls[0]?.query).toMatch(/^INSERT IGNORE INTO seed_job/);
    expect(first.calls[0]?.params).toEqual(['northwind', JSON.stringify(job), AT]);
    const next = sql(undefined);
    await next.store.save(job, 4);
    expect(next.calls[0]?.query).toMatch(/WHERE id = \? AND version = \?$/);
    expect(next.calls[0]?.params).toEqual([JSON.stringify(job), AT, 'northwind', 4]);
  });

  it('waits for its table before reading or writing', async () => {
    const ready = vi.fn(() => Promise.resolve());
    const client: SqlClient = {
      select: () => Promise.resolve([]),
      modify: () => Promise.resolve({ affectedRows: 1 }),
    };
    const store = createSqlSeedJobStore({ client, now: () => AT, ready });
    await store.current();
    await store.save(job, 0);
    expect(ready).toHaveBeenCalledTimes(2);
  });

  it('reports a conflict when someone else wrote first', async () => {
    await expect(sql(undefined, 0).store.save(job, 2)).resolves.toBe('conflict');
  });

  it('refuses a row it cannot read', async () => {
    await expect(sql({ doc_json: '{}', version: 1 }).store.current()).rejects.toBeInstanceOf(
      IntegrityError,
    );
  });
});
