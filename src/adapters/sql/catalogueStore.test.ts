import { describe, expect, it, vi } from 'vitest';
import { canonicalJson } from '../../domain/evidence/chain';
import { DEMO_CATALOGUE } from '../../domain/rules/builtin';
import { ConfigError, ValidationError } from '../../platform/errors';
import { createSqlCatalogueStore } from './catalogueStore';
import type { SqlClient, SqlParam } from './client';

const legacyRow = {
  catalogue_json: JSON.stringify(DEMO_CATALOGUE),
  updated_at: '2026-11-01T09:00:00.000Z',
};
const eventRow = (version: number, doc: unknown = DEMO_CATALOGUE) => ({
  version,
  doc_json: canonicalJson(doc),
  reason: null,
  actor: 'acc-ana',
  at: '2026-11-14T02:00:00.000Z',
  hash: String(version).repeat(64),
});

/** Answers each SELECT by the table it reads. */
function client(tables: { legacy?: unknown[]; events?: unknown[] }, affectedRows = 1) {
  return {
    select: vi.fn((query: string, ...params: SqlParam[]) => {
      if (query.includes('FROM impact_catalogue')) return Promise.resolve(tables.legacy ?? []);
      const events = tables.events ?? [];
      if (query.includes('version = ?')) {
        return Promise.resolve(
          events.filter((row) => (row as { version: number }).version === params[1]),
        );
      }
      return Promise.resolve(events);
    }),
    modify: vi.fn<SqlClient['modify']>(() => Promise.resolve({ affectedRows })),
  } satisfies SqlClient;
}
const store = (sql: SqlClient) =>
  createSqlCatalogueStore({ client: sql, sha256: () => 'f'.repeat(64) });
const write = (doc: unknown, expectedVersion = 0) => ({
  doc: doc as typeof DEMO_CATALOGUE,
  expectedVersion,
  by: 'acc-ana',
  at: '2026-11-14T02:00:00.000Z',
  reason: null,
  idempotencyKey: 'k',
  requestHash: 'r'.repeat(64),
});

describe('SqlCatalogueStore (F1.2 C4)', () => {
  it('has no catalogue on a fresh installation', async () => {
    const catalogue = store(client({}));
    await expect(catalogue.get()).resolves.toBeNull();
    await expect(catalogue.history(10)).resolves.toEqual([]);
  });

  it('reads a catalogue from before the log began as version 0', async () => {
    const catalogue = store(client({ legacy: [legacyRow] }));
    await expect(catalogue.get()).resolves.toEqual({ catalogue: DEMO_CATALOGUE, version: 0 });
    await expect(catalogue.current()).resolves.toMatchObject({ version: 0, by: null });
  });

  it('reads the latest saved version over the old row, and lists the history ending with it', async () => {
    const sql = client({ legacy: [legacyRow], events: [eventRow(2), eventRow(1)] });
    await expect(store(sql).get()).resolves.toEqual({ catalogue: DEMO_CATALOGUE, version: 2 });
    const history = await store(sql).history(10);
    expect(history.map((v) => v.version)).toEqual([2, 1, 0]);
    expect((await store(sql).history(2)).map((v) => v.version)).toEqual([2, 1]);
  });

  it('refuses a stored catalogue that no longer validates', async () => {
    const bad = (rows: { legacy?: unknown[]; events?: unknown[] }) => store(client(rows)).get();
    await expect(
      bad({ legacy: [{ ...legacyRow, catalogue_json: '{"schemaVersion":1}' }] }),
    ).rejects.toBeInstanceOf(ConfigError);
    await expect(
      bad({ legacy: [{ ...legacyRow, catalogue_json: 'not json' }] }),
    ).rejects.toBeInstanceOf(ConfigError);
    await expect(bad({ legacy: [{ nothing: true }] })).rejects.toBeInstanceOf(ConfigError);
    await expect(bad({ events: [eventRow(1, { schemaVersion: 1 })] })).rejects.toBeInstanceOf(
      ConfigError,
    );
  });

  it('saves the next version through the log', async () => {
    const sql = client({ legacy: [legacyRow] });
    await expect(store(sql).save(write(DEMO_CATALOGUE))).resolves.toEqual({
      kind: 'saved',
      version: 1,
    });
    expect(sql.modify.mock.calls[0]?.[0]).toMatch(/^INSERT IGNORE INTO setting_event/);
    expect(sql.modify.mock.calls[0]?.[1]).toBe('catalogue');
    await expect(store(client({})).applied('k')).resolves.toBeNull();
  });

  it('refuses to write a catalogue that would not validate, so a bad write cannot break every read', async () => {
    const sql = client({});
    const broken = {
      ...DEMO_CATALOGUE,
      customers: DEMO_CATALOGUE.customers.map((c) => ({ ...c, orgId: '' })),
    };
    await expect(store(sql).save(write(broken))).rejects.toBeInstanceOf(ValidationError);
    expect(sql.modify).not.toHaveBeenCalled();
  });
});
