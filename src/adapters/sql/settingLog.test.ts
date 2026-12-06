import { describe, expect, it, vi } from 'vitest';
import { canonicalJson, GENESIS_HASH } from '../../domain/evidence/chain';
import { IntegrityError, ValidationError } from '../../platform/errors';
import type { SqlClient } from './client';
import { createSqlSettingLog } from './settingLog';

const sha256 = (text: string) => `h(${text.length})`.padEnd(64, '0');
const doc = { schemaVersion: 1, roles: {} };
const write = {
  doc,
  expectedVersion: 1,
  by: 'acc-admin',
  at: '2026-11-14T02:00:00.000Z',
  reason: null,
  idempotencyKey: 'k-1',
  requestHash: 'r'.repeat(64),
};
const row = (version: number, overrides: Record<string, unknown> = {}) => ({
  version,
  doc_json: JSON.stringify(doc),
  reason: null,
  actor: 'acc-admin',
  at: '2026-11-14T01:00:00.000Z',
  hash: 'p'.repeat(64),
  ...overrides,
});

function client(selects: unknown[][], affectedRows = 1) {
  const queue = [...selects];
  return {
    select: vi.fn(() => Promise.resolve(queue.shift() ?? [])),
    modify: vi.fn<SqlClient['modify']>(() => Promise.resolve({ affectedRows })),
  } satisfies SqlClient;
}

const log = (sql: SqlClient) =>
  createSqlSettingLog({ client: sql, sha256 }).of('roles', (value) => value as typeof doc);

describe('SqlSettingLog (F1.1 P5)', () => {
  it('reads the latest version, or nothing before the first save', async () => {
    await expect(log(client([[]])).current()).resolves.toBeNull();
    const sql = client([[row(3, { version: '3', reason: 'x' })]]);
    await expect(log(sql).current()).resolves.toEqual({
      version: 3,
      doc,
      by: 'acc-admin',
      at: '2026-11-14T01:00:00.000Z',
      reason: 'x',
    });
    expect(sql.select).toHaveBeenCalledWith(
      'SELECT version, doc_json, reason, actor, at, hash FROM setting_event WHERE kind = ? ORDER BY version DESC LIMIT 1',
      'roles',
    );
  });

  it('refuses a stored version that no longer parses', async () => {
    await expect(
      log(client([[row(1, { doc_json: 'not json' })]])).current(),
    ).rejects.toBeInstanceOf(IntegrityError);
    await expect(log(client([[{ version: 1 }]])).current()).rejects.toBeInstanceOf(IntegrityError);
  });

  it('appends the next version chained to the one the writer read', async () => {
    const sql = client([[row(1)]]);
    await expect(log(sql).save(write)).resolves.toEqual({ kind: 'saved', version: 2 });
    const hash = sha256(
      canonicalJson({
        kind: 'roles',
        version: 2,
        doc,
        reason: null,
        actor: 'acc-admin',
        at: write.at,
        prevHash: 'p'.repeat(64),
      }),
    );
    expect(sql.modify).toHaveBeenCalledWith(
      'INSERT IGNORE INTO setting_event (kind, version, doc_json, reason, actor, at, prev_hash, hash, idempotency_key, request_hash, schema_version) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      'roles',
      2,
      canonicalJson(doc),
      null,
      'acc-admin',
      write.at,
      'p'.repeat(64),
      hash,
      'k-1',
      'r'.repeat(64),
      1,
    );
  });

  it('starts the chain at version 1 from nothing', async () => {
    const sql = client([]);
    await expect(log(sql).save({ ...write, expectedVersion: 0 })).resolves.toEqual({
      kind: 'saved',
      version: 1,
    });
    expect(sql.select).not.toHaveBeenCalled();
    // Arguments: the statement, then kind, version, doc, reason, actor, at, prev_hash, hash.
    expect(sql.modify.mock.calls[0]?.[7]).toBe(GENESIS_HASH);
    expect(sql.modify.mock.calls[0]?.[8]).not.toBe(GENESIS_HASH);
  });

  it('reports a conflict when the version read is no longer the latest', async () => {
    // The version read is gone (never existed): someone else's write is the latest.
    await expect(log(client([[]])).save(write)).resolves.toEqual({ kind: 'conflict' });
    // The place was taken and the key is unused.
    await expect(log(client([[row(1)], []], 0)).save(write)).resolves.toEqual({
      kind: 'conflict',
    });
  });

  it('tells a retry from a reused idempotency key', async () => {
    const applied = { kind: 'roles', version: '2', request_hash: 'r'.repeat(64) };
    await expect(log(client([[row(1)], [applied]], 0)).save(write)).resolves.toEqual({
      kind: 'repeat',
      version: 2,
    });
    const other = { ...applied, request_hash: 'x'.repeat(64) };
    await expect(log(client([[row(1)], [other]], 0)).save(write)).resolves.toEqual({
      kind: 'key_reused',
    });
    const elsewhere = { ...applied, kind: 'profile' };
    await expect(log(client([[row(1)], [elsewhere]], 0)).save(write)).resolves.toEqual({
      kind: 'key_reused',
    });
  });

  it('refuses a value too large for its column before writing', async () => {
    const sql = client([[row(1)]]);
    await expect(log(sql).save({ ...write, by: 'a'.repeat(129) })).rejects.toBeInstanceOf(
      ValidationError,
    );
    expect(sql.modify).not.toHaveBeenCalled();
  });

  it('says what an idempotency key was used for, before any rule runs', async () => {
    const applied = { kind: 'roles', version: 2, request_hash: 'r'.repeat(64) };
    await expect(log(client([[applied]])).applied('k-1')).resolves.toEqual({
      kind: 'applied',
      version: 2,
      requestHash: 'r'.repeat(64),
    });
    await expect(log(client([[{ ...applied, kind: 'profile' }]])).applied('k-1')).resolves.toEqual({
      kind: 'elsewhere',
    });
    await expect(log(client([[]])).applied('k-1')).resolves.toBeNull();
    await expect(log(client([[{ kind: 'roles' }]])).applied('k-1')).rejects.toBeInstanceOf(
      IntegrityError,
    );
  });

  it('lists the newest versions first, a few rows per query to stay under Forge SQL’s 4 MiB answer', async () => {
    const sql = client([
      [row(5), row(4), row(3)],
      [row(2), row(1)],
    ]);
    await expect(log(sql).history(20)).resolves.toHaveLength(5);
    expect(sql.select).toHaveBeenNthCalledWith(
      1,
      // Forge SQL rejects a bound LIMIT or OFFSET (seen on a real site, 6 Dec 2026),
      // so both are written into the query.
      'SELECT version, doc_json, reason, actor, at, hash FROM setting_event WHERE kind = ? ORDER BY version DESC LIMIT 3 OFFSET 0',
      'roles',
    );
    expect(sql.select).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('LIMIT 3 OFFSET 3'),
      'roles',
    );
    expect(sql.select).toHaveBeenCalledTimes(2);
  });

  it('stops at the limit asked for', async () => {
    const sql = client([
      [row(5), row(4), row(3)],
      [row(2), row(1), row(0)],
    ]);
    await expect(log(sql).history(4)).resolves.toHaveLength(4);
    expect(sql.select).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('LIMIT 1 OFFSET 3'),
      'roles',
    );
  });

  it('measures a document in bytes, as the database stores it', async () => {
    const sql = client([[row(1)]]);
    // 400,000 characters of three bytes each: within the character count, over the byte limit.
    const wide = { ...doc, note: '€'.repeat(400_000) };
    await expect(log(sql).save({ ...write, doc: wide })).rejects.toThrow(/too large/);
    expect(sql.modify).not.toHaveBeenCalled();
  });
});
