import { z } from 'zod';
import { IntegrityError } from '../../platform/errors';
import type { JqlWriteLog } from '../../ports/issueProperty';
import type { SqlClient } from './client';

// One row per incident whose `clockwork.state` Clockwork has written (ADR-46).
// Two writers may race (the tick and a person's action); the next change of
// state settles it, so a plain upsert is enough.

export interface SqlJqlWriteLogDeps {
  readonly client: SqlClient;
  readonly now: () => string;
}

const rowSchema = z.object({ doc_hash: z.string() });

export function createSqlJqlWriteLog(deps: SqlJqlWriteLogDeps): JqlWriteLog {
  const { client } = deps;
  return {
    async lastHash(issueId) {
      const [row] = await client.select(
        'SELECT doc_hash FROM jql_state WHERE issue_id = ?',
        issueId,
      );
      if (row === undefined) return null;
      const parsed = rowSchema.safeParse(row);
      if (!parsed.success) throw new IntegrityError({ cause: parsed.error });
      return parsed.data.doc_hash;
    },
    async remember(issueId, hash) {
      await client.modify(
        'INSERT INTO jql_state (issue_id, doc_hash, updated_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE doc_hash = VALUES(doc_hash), updated_at = VALUES(updated_at)',
        issueId,
        hash,
        deps.now(),
      );
    },
  };
}
