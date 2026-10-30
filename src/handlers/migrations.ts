import { migrationRunner } from '@forge/sql';
import { runMigrations } from '../adapters/sql/migrations';
import { createLogger } from '../platform/logger';

// The one migration entry point, invoked on install, on major upgrades and
// hourly, so a migration shipped in a minor version is applied within the hour.
const logger = createLogger();

export async function run(): Promise<void> {
  const started = performance.now();
  const durationMs = () => Math.round(performance.now() - started);
  try {
    await runMigrations(migrationRunner);
    logger.info('migrations.completed', {
      component: 'migrations',
      durationMs: durationMs(),
      outcome: 'ok',
    });
  } catch (error) {
    // Logged, then rethrown so the platform retries; the hourly trigger catches up.
    logger.error('migrations.failed', {
      component: 'migrations',
      durationMs: durationMs(),
      outcome: 'error',
      errorName: error instanceof Error ? error.name : 'unknown',
    });
    throw error;
  }
}
