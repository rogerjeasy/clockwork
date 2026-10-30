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
const selectResultSchema = z.object({ rows: z.array(z.unknown()) });
const modifyResultSchema = z.object({ rows: z.object({ affectedRows: z.number() }) });

/**
 * Wraps `@forge/sql`. Every statement is parameterised (one statement per call,
 * as Forge SQL requires); driver messages, which can quote SQL, never reach users.
 */
export function createForgeSqlClient(api: ForgeSqlApi): SqlClient {
  async function run(query: string, params: SqlParam[]): Promise<unknown> {
    try {
      return await api
        .prepare(query)
        .bindParams(...params)
        .execute();
    } catch (cause) {
      throw new UpstreamUnavailable(STORE_UNAVAILABLE, { cause });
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
