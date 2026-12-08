import { describe, expect, it, vi } from 'vitest';
import { IntegrityError } from '../../platform/errors';
import type { SqlClient, SqlParam } from './client';
import { createSqlJqlWriteLog } from './jqlWriteLog';

const AT = '2026-11-14T06:00:00.000Z';
const HASH = 'a'.repeat(64);

function sql(rows: readonly unknown[] = []) {
  const calls: { query: string; params: SqlParam[] }[] = [];
  const client: SqlClient = {
    select: vi.fn((query: string, ...params: SqlParam[]) => {
      calls.push({ query, params });
      return Promise.resolve(rows);
    }),
    modify: vi.fn((query: string, ...params: SqlParam[]) => {
      calls.push({ query, params });
      return Promise.resolve({ affectedRows: 1 });
    }),
  };
  return { log: createSqlJqlWriteLog({ client, now: () => AT }), calls };
}

describe('SqlJqlWriteLog (ADR-46)', () => {
  it('knows no hash for an incident never written', async () => {
    const { log, calls } = sql();
    await expect(log.lastHash('10042')).resolves.toBeNull();
    expect(calls[0]).toEqual({
      query: 'SELECT doc_hash FROM jql_state WHERE issue_id = ?',
      params: ['10042'],
    });
  });

  it('reads back the hash last remembered', async () => {
    const { log } = sql([{ doc_hash: HASH }]);
    await expect(log.lastHash('10042')).resolves.toBe(HASH);
  });

  it('remembers a hash with one upsert', async () => {
    const { log, calls } = sql();
    await log.remember('10042', HASH);
    expect(calls[0]).toEqual({
      query:
        'INSERT INTO jql_state (issue_id, doc_hash, updated_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE doc_hash = VALUES(doc_hash), updated_at = VALUES(updated_at)',
      params: ['10042', HASH, AT],
    });
  });

  it('refuses a row it cannot read', async () => {
    const { log } = sql([{ doc_hash: 42 }]);
    await expect(log.lastHash('10042')).rejects.toBeInstanceOf(IntegrityError);
  });
});
