import sql, { migrationRunner } from '@forge/sql';
import { createForgeSqlClient, type SqlClient } from '../adapters/sql/client';
import { migrateOnce } from '../adapters/sql/migrations';

// One readiness per instance, shared by every client the instance builds: the
// migrations run before its first statement and never again (`migrateOnce`).
const ready = migrateOnce(migrationRunner);

/**
 * The SQL client every handler uses. Its first statement waits for the
 * migrations, so a table a minor deploy added exists before any resolver,
 * trigger or consumer reads it, without waiting for the hourly run.
 */
export function createSqlClient(): SqlClient {
  return createForgeSqlClient(sql, ready);
}
