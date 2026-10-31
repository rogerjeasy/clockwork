import { describe, expect, it, vi } from 'vitest';
import { ConfigError } from '../../platform/errors';
import type { SqlClient } from './client';
import { createSqlRoleMappingStore } from './roleMappingStore';

const row = (doc: unknown) => ({
  version: 1,
  doc_json: JSON.stringify(doc),
  reason: null,
  actor: 'acc-admin',
  at: '2026-11-14T02:00:00.000Z',
  hash: 'a'.repeat(64),
});
const client = (rows: unknown[]): SqlClient => ({
  select: vi.fn(() => Promise.resolve(rows)),
  modify: vi.fn(() => Promise.resolve({ affectedRows: 1 })),
});
const store = (rows: unknown[]) =>
  createSqlRoleMappingStore({ client: client(rows), sha256: () => 'f'.repeat(64) });

describe('SqlRoleMappingStore (F1.1 P3, P5)', () => {
  it('reads the latest mapping from the roles log', async () => {
    const mapping = {
      schemaVersion: 1,
      roles: { legal: [{ kind: 'group', groupId: 'g', name: 'legal' }] },
    };
    await expect(store([row(mapping)]).current()).resolves.toMatchObject({
      version: 1,
      doc: mapping,
    });
    await expect(store([]).current()).resolves.toBeNull();
  });

  it('refuses a stored mapping that no longer validates', async () => {
    await expect(store([row({ schemaVersion: 2 })]).current()).rejects.toBeInstanceOf(ConfigError);
  });
});
