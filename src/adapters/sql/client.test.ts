import { describe, expect, it, vi } from 'vitest';
import { UpstreamUnavailable } from '../../platform/errors';
import { createForgeSqlClient, type ForgeSqlApi } from './client';

// Result shapes as documented at
// https://developer.atlassian.com/platform/forge/storage-reference/sql-api/
const SELECT_RESULT = { rows: [{ seq: '1', hash: 'a'.repeat(64) }] };
const UPDATE_RESULT = {
  rows: {
    affectedRows: 1,
    fieldCount: 0,
    info: '',
    insertId: 0,
    serverStatus: 2,
    warningStatus: 0,
  },
};

function api(result: unknown) {
  const execute = vi.fn(() => Promise.resolve(result));
  const bindParams = vi.fn(() => ({ execute }));
  const prepare = vi.fn(() => ({ bindParams }));
  return { api: { prepare } as unknown as ForgeSqlApi, prepare, bindParams };
}

describe('createForgeSqlClient', () => {
  it('runs a parameterised SELECT and returns its rows', async () => {
    const { api: sql, prepare, bindParams } = api(SELECT_RESULT);
    const rows = await createForgeSqlClient(sql).select('SELECT seq FROM t WHERE k = ?', 'INC-1');
    expect(rows).toEqual(SELECT_RESULT.rows);
    expect(prepare).toHaveBeenCalledWith('SELECT seq FROM t WHERE k = ?');
    expect(bindParams).toHaveBeenCalledWith('INC-1');
  });

  it('returns the affected row count of a write', async () => {
    const { api: sql } = api(UPDATE_RESULT);
    await expect(createForgeSqlClient(sql).modify('INSERT INTO t VALUES (?)', 1)).resolves.toEqual({
      affectedRows: 1,
    });
  });

  it('reports a result it cannot read as the store being unavailable', async () => {
    const { api: sql } = api({ rows: 'nonsense' });
    await expect(createForgeSqlClient(sql).select('SELECT 1')).rejects.toBeInstanceOf(
      UpstreamUnavailable,
    );
    await expect(createForgeSqlClient(sql).modify('DELETE FROM t')).rejects.toBeInstanceOf(
      UpstreamUnavailable,
    );
  });

  it('wraps driver errors without passing their text to users', async () => {
    const execute = vi.fn(() => Promise.reject(new Error('ER_PARSE_ERROR near SELECT secret')));
    const sql = { prepare: () => ({ bindParams: () => ({ execute }) }) } as unknown as ForgeSqlApi;
    const error = await createForgeSqlClient(sql)
      .select('SELECT 1')
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UpstreamUnavailable);
    expect((error as Error).message).not.toContain('secret');
  });

  it('keeps the driver’s error code for the logs, when it is a plain code', async () => {
    const failing = (cause: Error) =>
      createForgeSqlClient({
        prepare: () => ({ bindParams: () => ({ execute: () => Promise.reject(cause) }) }),
      } as unknown as ForgeSqlApi)
        .select('SELECT 1')
        .catch((e: unknown) => e);
    const coded = Object.assign(new Error('near LIMIT'), { code: 'SQL_EXECUTION_ERROR' });
    await expect(failing(coded)).resolves.toMatchObject({ upstreamCode: 'SQL_EXECUTION_ERROR' });
    const chatty = Object.assign(new Error('x'), { code: 'near SELECT secret' });
    await expect(failing(chatty)).resolves.toMatchObject({ upstreamCode: undefined });
  });
});
