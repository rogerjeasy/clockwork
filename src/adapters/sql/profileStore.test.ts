import { describe, expect, it, vi } from 'vitest';
import { canonicalJson } from '../../domain/evidence/chain';
import { DEMO_PROFILE } from '../../domain/rules/builtin';
import { ConfigError } from '../../platform/errors';
import type { SqlClient, SqlParam } from './client';
import { createSqlProfileStore } from './profileStore';

const SET_UP = '2026-11-01T09:00:00.000Z';
const legacyRow = { profile_json: JSON.stringify(DEMO_PROFILE), updated_at: SET_UP };
const eventRow = (version: number, doc: unknown = DEMO_PROFILE) => ({
  version,
  doc_json: canonicalJson(doc),
  reason: null,
  actor: 'acc-admin',
  at: `2026-11-1${String(version)}T10:00:00.000Z`,
  hash: String(version).repeat(64),
});

/** Answers each SELECT by the table it reads, so the tests do not depend on query order. */
function client(tables: { legacy?: unknown[]; events?: unknown[] }, affectedRows = 1) {
  const select = vi.fn((query: string, ...params: SqlParam[]) => {
    if (query.includes('FROM entity_profile')) return Promise.resolve(tables.legacy ?? []);
    const events = tables.events ?? [];
    if (query.includes('version = ?')) {
      return Promise.resolve(
        events.filter((row) => (row as { version: number }).version === params[1]),
      );
    }
    return Promise.resolve(events);
  });
  return {
    select,
    modify: vi.fn<SqlClient['modify']>(() => Promise.resolve({ affectedRows })),
  } satisfies SqlClient;
}

const store = (sql: SqlClient) =>
  createSqlProfileStore({ client: sql, sha256: () => 'f'.repeat(64) });

describe('SqlProfileStore (F1.1 P5)', () => {
  it('has no profile on a fresh installation', async () => {
    const profiles = store(client({}));
    await expect(profiles.get()).resolves.toBeNull();
    await expect(profiles.current()).resolves.toBeNull();
    await expect(profiles.activatedAt()).resolves.toBeNull();
    await expect(profiles.history(10)).resolves.toEqual([]);
  });

  it('reads a profile from before the log began as version 0, author unknown', async () => {
    const profiles = store(client({ legacy: [legacyRow] }));
    await expect(profiles.current()).resolves.toEqual({
      version: 0,
      doc: DEMO_PROFILE,
      by: null,
      at: SET_UP,
      reason: null,
    });
    await expect(profiles.get()).resolves.toEqual(DEMO_PROFILE);
    await expect(profiles.activatedAt()).resolves.toBe(SET_UP);
  });

  it('reads the latest saved version over the old row, and keeps the set-up time', async () => {
    const renamed = { ...DEMO_PROFILE, name: 'Northwind' };
    const profiles = store(client({ legacy: [legacyRow], events: [eventRow(2, renamed)] }));
    await expect(profiles.get()).resolves.toEqual(renamed);
    await expect(profiles.activatedAt()).resolves.toBe(SET_UP);
  });

  it('dates a profile first saved through the log from its first version', async () => {
    const profiles = store(client({ events: [eventRow(1)] }));
    await expect(profiles.activatedAt()).resolves.toBe('2026-11-11T10:00:00.000Z');
    const unreadable = store(client({ events: [{ ...eventRow(1), at: 'yesterday' }] }));
    await expect(unreadable.activatedAt()).rejects.toBeInstanceOf(ConfigError);
  });

  it('lists the history newest first, ending with the version-0 profile', async () => {
    const profiles = store(client({ legacy: [legacyRow], events: [eventRow(2), eventRow(1)] }));
    const history = await profiles.history(10);
    expect(history.map((v) => v.version)).toEqual([2, 1, 0]);
    expect(
      (await store(client({ legacy: [legacyRow], events: [eventRow(2)] })).history(1)).map(
        (v) => v.version,
      ),
    ).toEqual([2]);
  });

  it('refuses a stored profile that no longer validates', async () => {
    await expect(
      store(
        client({ legacy: [{ profile_json: '{"schemaVersion":1}', updated_at: SET_UP }] }),
      ).get(),
    ).rejects.toBeInstanceOf(ConfigError);
    await expect(
      store(client({ legacy: [{ profile_json: 'not json', updated_at: SET_UP }] })).get(),
    ).rejects.toBeInstanceOf(ConfigError);
    await expect(store(client({ legacy: [{ profile: 'wrong' }] })).get()).rejects.toBeInstanceOf(
      ConfigError,
    );
    await expect(
      store(client({ events: [eventRow(1, { schemaVersion: 1 })] })).get(),
    ).rejects.toBeInstanceOf(ConfigError);
  });

  it('saves the next version through the log', async () => {
    const sql = client({ legacy: [legacyRow] });
    await expect(
      store(sql).save({
        doc: DEMO_PROFILE,
        expectedVersion: 0,
        by: 'acc-admin',
        at: '2026-11-14T02:00:00.000Z',
        reason: null,
        idempotencyKey: 'k',
        requestHash: 'r'.repeat(64),
      }),
    ).resolves.toEqual({ kind: 'saved', version: 1 });
    expect(sql.modify.mock.calls[0]?.[0]).toMatch(/^INSERT IGNORE INTO setting_event/);
    expect(sql.modify.mock.calls[0]?.[1]).toBe('profile');
    await expect(store(client({})).applied('k')).resolves.toBeNull();
  });
});
