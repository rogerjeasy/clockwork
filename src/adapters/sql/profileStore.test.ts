import { describe, expect, it, vi } from 'vitest';
import { DEMO_PROFILE } from '../../domain/rules/builtin';
import { ConfigError } from '../../platform/errors';
import type { SqlClient } from './client';
import { createSqlProfileStore } from './profileStore';

function client(rows: unknown[], affectedRows = 1) {
  return {
    select: vi.fn(() => Promise.resolve(rows)),
    modify: vi.fn(() => Promise.resolve({ affectedRows })),
  } satisfies SqlClient;
}

const store = (sql: SqlClient) =>
  createSqlProfileStore({ client: sql, now: () => '2026-11-14T02:00:00.000Z' });

describe('SqlProfileStore', () => {
  it('has no profile on a fresh installation', async () => {
    const sql = client([]);
    await expect(store(sql).get()).resolves.toBeNull();
    expect(sql.select).toHaveBeenCalledWith(
      'SELECT profile_json FROM entity_profile WHERE id = ?',
      'default',
    );
  });

  it('reads and validates the stored profile', async () => {
    await expect(
      store(client([{ profile_json: JSON.stringify(DEMO_PROFILE) }])).get(),
    ).resolves.toEqual(DEMO_PROFILE);
  });

  it('refuses a stored profile that no longer validates', async () => {
    await expect(
      store(client([{ profile_json: '{"schemaVersion":1}' }])).get(),
    ).rejects.toBeInstanceOf(ConfigError);
    await expect(store(client([{ profile_json: 'not json' }])).get()).rejects.toBeInstanceOf(
      ConfigError,
    );
  });

  it('refuses a stored row without the profile column', async () => {
    await expect(store(client([{ profile: 'wrong column' }])).get()).rejects.toBeInstanceOf(
      ConfigError,
    );
  });

  it('creates the profile only when none exists', async () => {
    const sql = client([], 1);
    await expect(store(sql).createIfMissing(DEMO_PROFILE)).resolves.toBe(true);
    expect(sql.modify).toHaveBeenCalledWith(
      'INSERT IGNORE INTO entity_profile (id, profile_json, schema_version, updated_at) VALUES (?, ?, ?, ?)',
      'default',
      JSON.stringify(DEMO_PROFILE),
      1,
      '2026-11-14T02:00:00.000Z',
    );
    await expect(store(client([], 0)).createIfMissing(DEMO_PROFILE)).resolves.toBe(false);
  });

  it('says when the profile was set up, which is when the tick starts chasing', async () => {
    const sql = client([{ updated_at: '2026-11-14T02:00:00.000Z' }]);
    await expect(store(sql).activatedAt()).resolves.toBe('2026-11-14T02:00:00.000Z');
    expect(sql.select).toHaveBeenCalledWith(
      'SELECT updated_at FROM entity_profile WHERE id = ?',
      'default',
    );
    await expect(store(client([])).activatedAt()).resolves.toBeNull();
    await expect(store(client([{ updated_at: 'yesterday' }])).activatedAt()).rejects.toBeInstanceOf(
      ConfigError,
    );
  });

  it('replaces the profile only if it is still the one read, keeping its set-up time', async () => {
    const sql = client([], 1);
    const next = { ...DEMO_PROFILE, name: 'Northwind group (demo, 2)' };
    await expect(store(sql).replace(DEMO_PROFILE, next)).resolves.toBe(true);
    expect(sql.modify).toHaveBeenCalledWith(
      'UPDATE entity_profile SET profile_json = ? WHERE id = ? AND profile_json = ?',
      JSON.stringify(next),
      'default',
      JSON.stringify(DEMO_PROFILE),
    );
    await expect(store(client([], 0)).replace(DEMO_PROFILE, next)).resolves.toBe(false);
  });
});
