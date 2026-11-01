import { z } from 'zod';
import { IntegrityError } from '../../platform/errors';
import type { RecordStatePort } from '../../ports/recordState';
import type { SqlClient } from './client';

// The Confluence record's bookkeeping (F7.3), one JSON document per id:
// `reach`, `space`, and `incident:<issue id>`. Only the record consumer
// writes, one event at a time, so a plain upsert is enough.

export interface SqlRecordStateStoreDeps {
  readonly client: SqlClient;
  readonly now: () => string;
}

const reachSchema = z.object({ status: z.enum(['available', 'unavailable']), at: z.string() });
const spaceSchema = z.object({
  spaceId: z.string(),
  spaceKey: z.string(),
  url: z.string().nullable(),
  mode: z.enum(['roles', 'legacy']),
  managedAccess: z.boolean(),
  readerGroupIds: z.array(z.string()),
});
const incidentSchema = z.object({
  issueKey: z.string(),
  pageId: z.string(),
  pageVersion: z.int().positive(),
  url: z.string().nullable(),
  syncedSeq: z.int().nonnegative(),
  syncedAt: z.string(),
  attached: z.array(z.string()),
  commented: z.boolean().default(false),
});
const rowSchema = z.object({ doc_json: z.string() });

export function createSqlRecordStateStore(deps: SqlRecordStateStoreDeps): RecordStatePort {
  const { client } = deps;

  async function read<T>(id: string, schema: z.ZodType<T>): Promise<T | null> {
    const [row] = await client.select('SELECT doc_json FROM record_state WHERE id = ?', id);
    if (row === undefined) return null;
    try {
      return schema.parse(JSON.parse(rowSchema.parse(row).doc_json));
    } catch (cause) {
      throw new IntegrityError({ cause });
    }
  }

  async function write(id: string, doc: unknown): Promise<void> {
    await client.modify(
      'INSERT INTO record_state (id, doc_json, updated_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE doc_json = VALUES(doc_json), updated_at = VALUES(updated_at)',
      id,
      JSON.stringify(doc),
      deps.now(),
    );
  }

  return {
    reach: () => read('reach', reachSchema),
    saveReach: (state) => write('reach', state),
    space: () => read('space', spaceSchema),
    saveSpace: (state) => write('space', state),
    incident: (issueId) => read(`incident:${issueId}`, incidentSchema),
    saveIncident: (issueId, state) => write(`incident:${issueId}`, state),
    async clearIncident(issueId) {
      await client.modify('DELETE FROM record_state WHERE id = ?', `incident:${issueId}`);
    },
  };
}
