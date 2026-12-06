import type sql from '@forge/sql';
import { z } from 'zod';
import { UpstreamUnavailable } from '../../platform/errors';

export type SqlParam = string | number | boolean | null;

/** The two operations the stores need, so they can be tested without Forge. */
export interface SqlClient {
  /** Runs a SELECT; rows are unvalidated and checked by each store. */
  select(query: string, ...params: SqlParam[]): Promise<readonly unknown[]>;
  /** Runs an INSERT, UPDATE or DELETE and reports how many rows it changed. */
  modify(query: string, ...params: SqlParam[]): Promise<{ affectedRows: number }>;
}

export type ForgeSqlApi = Pick<typeof sql, 'prepare'>;

const STORE_UNAVAILABLE = 'Clockwork’s storage did not respond. Try again in a moment.';
// Forge provisions SQL and runs the on-install migrations in the first minute
// after install, so a page opened at once finds no store yet. Retryable, so
// the pages wait and try again on their own (ui-shared useQuery).
const STORE_PREPARING =
  'Clockwork is finishing its setup on this site. This takes about a minute after it is installed.';
const selectResultSchema = z.object({ rows: z.array(z.unknown()) });
const modifyResultSchema = z.object({ rows: z.object({ affectedRows: z.number() }) });

// Forge SQL errors carry a fixed code (SQL_EXECUTION_ERROR, ...) besides a message
// that can quote SQL. Only something shaped like a code is kept, for the logs.
function codeOf(cause: unknown): { upstreamCode?: string } {
  const code: unknown =
    typeof cause === 'object' && cause !== null && 'code' in cause ? cause.code : null;
  return typeof code === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(code)
    ? { upstreamCode: code }
    : {};
}

/**
 * A count for a LIMIT or OFFSET, written into the query: Forge SQL rejects
 * them as bound parameters. Only a safe, non-negative whole number from code
 * gets this far, so nothing a caller typed can reach the SQL text.
 */
export function sqlCount(value: number): string {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError('sqlCount');
  return String(value);
}

/**
 * Wraps `@forge/sql`. Every statement is parameterised (one statement per call,
 * as Forge SQL requires); driver messages, which can quote SQL, never reach users.
 *
 * `ready` resolves once the schema is current (`migrateOnce`). Forge runs the
 * migrations on install, on a major upgrade and hourly, so after a minor deploy
 * that adds a table every caller would fail until the next hourly run; each
 * statement waits for it first, which costs nothing once it has run.
 */
export function createForgeSqlClient(api: ForgeSqlApi, ready: () => Promise<void>): SqlClient {
  async function run(query: string, params: SqlParam[]): Promise<unknown> {
    try {
      await ready();
    } catch (cause) {
      throw new UpstreamUnavailable(STORE_PREPARING, { cause, retryable: true, ...codeOf(cause) });
    }
    try {
      return await api
        .prepare(query)
        .bindParams(...params)
        .execute();
    } catch (cause) {
      throw new UpstreamUnavailable(STORE_UNAVAILABLE, { cause, ...codeOf(cause) });
    }
  }
  return {
    async select(query, ...params) {
      const result = selectResultSchema.safeParse(await run(query, params));
      if (!result.success)
        throw new UpstreamUnavailable(STORE_UNAVAILABLE, { cause: result.error });
      return result.data.rows;
    },
    async modify(query, ...params) {
      const result = modifyResultSchema.safeParse(await run(query, params));
      if (!result.success)
        throw new UpstreamUnavailable(STORE_UNAVAILABLE, { cause: result.error });
      return { affectedRows: result.data.rows.affectedRows };
    },
  };
}
