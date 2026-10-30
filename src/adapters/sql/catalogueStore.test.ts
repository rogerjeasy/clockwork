import { describe, expect, it, vi } from 'vitest';
import { DEMO_CATALOGUE } from '../../domain/rules/builtin';
import { ConfigError, ValidationError } from '../../platform/errors';
import { createSqlCatalogueStore } from './catalogueStore';
import type { SqlClient } from './client';

const NOW = '2026-11-14T02:00:00.000Z';

function client(rows: unknown[], affectedRows = 1) {
  return {
    select: vi.fn(() => Promise.resolve(rows)),
    modify: vi.fn(() => Promise.resolve({ affectedRows })),
  } satisfies SqlClient;
}

const store = (sql: SqlClient) => createSqlCatalogueStore({ client: sql, now: () => NOW });

describe('SqlCatalogueStore', () => {
  it('has no catalogue on a fresh installation', async () => {
    const sql = client([]);
    await expect(store(sql).get()).resolves.toBeNull();
    expect(sql.select).toHaveBeenCalledWith(
      'SELECT catalogue_json, version FROM impact_catalogue WHERE id = ?',
      'default',
    );
  });

  it('reads and validates the stored catalogue with its version', async () => {
    const rows = [{ catalogue_json: JSON.stringify(DEMO_CATALOGUE), version: 3 }];
    await expect(store(client(rows)).get()).resolves.toEqual({
      catalogue: DEMO_CATALOGUE,
      version: 3,
    });
  });

  it('refuses a stored catalogue that no longer validates or parses', async () => {
    for (const catalogue_json of ['{"schemaVersion":1}', 'not json']) {
      await expect(store(client([{ catalogue_json, version: 1 }])).get()).rejects.toBeInstanceOf(
        ConfigError,
      );
    }
    await expect(store(client([{ version: 1 }])).get()).rejects.toBeInstanceOf(ConfigError);
  });

  it('creates the first catalogue only when none exists', async () => {
    const sql = client([], 1);
    await expect(store(sql).save(DEMO_CATALOGUE, null)).resolves.toBe(true);
    expect(sql.modify).toHaveBeenCalledWith(
      'INSERT IGNORE INTO impact_catalogue (id, catalogue_json, version, schema_version, updated_at) VALUES (?, ?, 1, 1, ?)',
      'default',
      JSON.stringify(DEMO_CATALOGUE),
      NOW,
    );
    await expect(store(client([], 0)).save(DEMO_CATALOGUE, null)).resolves.toBe(false);
  });

  it('replaces the catalogue only if nobody saved since it was read', async () => {
    const sql = client([], 1);
    await expect(store(sql).save(DEMO_CATALOGUE, 3)).resolves.toBe(true);
    expect(sql.modify).toHaveBeenCalledWith(
      'UPDATE impact_catalogue SET catalogue_json = ?, version = ?, updated_at = ? WHERE id = ? AND version = ?',
      JSON.stringify(DEMO_CATALOGUE),
      4,
      NOW,
      'default',
      3,
    );
    await expect(store(client([], 0)).save(DEMO_CATALOGUE, 3)).resolves.toBe(false);
  });

  it('refuses to write a catalogue that would not validate, so a bad write cannot break every read', async () => {
    const sql = client([], 1);
    const broken = {
      ...DEMO_CATALOGUE,
      customers: DEMO_CATALOGUE.customers.map((c) => ({ ...c, orgId: '' })),
    };
    await expect(store(sql).save(broken, null)).rejects.toBeInstanceOf(ValidationError);
    expect(sql.modify).not.toHaveBeenCalled();
  });
});
