import {
  DEMO_INCIDENT_ROLES,
  REMOVE_STEPS,
  SEED_NOTES,
  SEED_STEP_STATUSES,
  SEED_STEPS,
} from '@clockwork/shared';
import { z } from 'zod';
import type { SeedJob } from '../../domain/seed/job';
import { IntegrityError } from '../../platform/errors';
import type { SeedJobStorePort } from '../../ports/seedJobs';
import type { SqlClient } from './client';

// The Northwind demo's job (F12): one row, written compare-and-set on its
// version, because the resolver starts jobs while the consumer moves them on.

const ID = 'northwind';
const text = z.string().min(1);

const jobSchema = z.object({
  schemaVersion: z.literal(1),
  runId: text,
  operation: z.enum(['seed', 'remove']),
  requestedBy: text,
  requestedAt: text,
  updatedAt: text,
  finishedAt: text.nullable(),
  project: z.object({ key: text, name: text, id: text, issueTypeId: text }).nullable(),
  steps: z.array(
    z.object({
      id: z.enum([...SEED_STEPS, ...REMOVE_STEPS]),
      status: z.enum(SEED_STEP_STATUSES),
      note: z.enum(SEED_NOTES).nullable(),
      count: z.int().nonnegative().nullable(),
    }),
  ),
  created: z.object({
    organizationIds: z.array(text),
    incidents: z.array(
      z.object({
        role: z.enum(DEMO_INCIDENT_ROLES),
        id: text,
        key: text,
        present: z.boolean(),
        nonce: text,
      }),
    ),
    rolesVersion: z.int().nonnegative().nullable(),
  }),
  intent: z.object({ role: z.enum(DEMO_INCIDENT_ROLES), nonce: text }).nullable(),
}) satisfies z.ZodType<SeedJob>;

const rowSchema = z.object({ doc_json: z.string(), version: z.coerce.number().int() });

export function createSqlSeedJobStore(deps: {
  readonly client: SqlClient;
  readonly now: () => string;
  /** Resolves once the table exists (see `migrateOnce`). */
  readonly ready?: () => Promise<void>;
}): SeedJobStorePort {
  const { client } = deps;
  const ready = deps.ready ?? (() => Promise.resolve());
  return {
    async current() {
      await ready();
      const [row] = await client.select('SELECT doc_json, version FROM seed_job WHERE id = ?', ID);
      if (row === undefined) return null;
      try {
        const { doc_json, version } = rowSchema.parse(row);
        return { job: jobSchema.parse(JSON.parse(doc_json)), version };
      } catch (cause) {
        throw new IntegrityError({ cause });
      }
    },

    async save(job, expectedVersion) {
      await ready();
      const doc = JSON.stringify(job);
      // INSERT IGNORE: a row someone else created first leaves nothing changed.
      const { affectedRows } =
        expectedVersion === 0
          ? await client.modify(
              'INSERT IGNORE INTO seed_job (id, doc_json, version, updated_at) VALUES (?, ?, 1, ?)',
              ID,
              doc,
              deps.now(),
            )
          : await client.modify(
              'UPDATE seed_job SET doc_json = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ?',
              doc,
              deps.now(),
              ID,
              expectedVersion,
            );
      return affectedRows === 1 ? 'saved' : 'conflict';
    },
  };
}
