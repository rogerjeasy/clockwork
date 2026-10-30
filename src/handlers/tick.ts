import { createHash } from 'node:crypto';
import api from '@forge/api';
import sql from '@forge/sql';
import { createCommentAdapter } from '../adapters/jira/commentAdapter';
import { createIncidentSearchAdapter } from '../adapters/jira/incidentSearchAdapter';
import type { JiraRequest } from '../adapters/jira/request';
import { createForgeSqlClient } from '../adapters/sql/client';
import { createSqlIncidentStore } from '../adapters/sql/incidentStore';
import { createSqlProfileStore } from '../adapters/sql/profileStore';
import { BUILTIN_REGIMES } from '../domain/rules/builtin';
import { AppError, UpstreamUnavailable } from '../platform/errors';
import { createLogger } from '../platform/logger';
import { createTickService } from '../services/escalation/tick';

// Composition root for the five-minute tick. It has no user, so Jira is read
// and written as the app (ARCHITECTURE.md §15: scheduled tick, internal comments).
const logger = createLogger();
const http = { logger };
const nowIso = () => new Date().toISOString();
const sha256 = (input: string) => createHash('sha256').update(input).digest('hex');
const asApp: JiraRequest = (path, init) => api.asApp().requestJira(path, init);

const sqlClient = createForgeSqlClient(sql);
const tick = createTickService({
  search: createIncidentSearchAdapter({ requestJira: asApp, http }),
  incidents: createSqlIncidentStore({ client: sqlClient, sha256 }),
  profiles: createSqlProfileStore({ client: sqlClient, now: nowIso }),
  comments: createCommentAdapter({ requestJira: asApp, http }),
  regimes: BUILTIN_REGIMES,
  now: nowIso,
  sha256,
});

/** Error fields safe to log: names and HTTP status only, never messages or bodies. */
function describe(error: unknown) {
  const name = error instanceof Error ? error.name : 'unknown';
  // The cause's name tells a schema mismatch (ZodError) from a refusal.
  const cause =
    error instanceof Error && error.cause instanceof Error ? `:${error.cause.name}` : '';
  return {
    errorCode: error instanceof AppError ? error.code : 'INTERNAL',
    errorName: `${name}${cause}`,
    ...(error instanceof UpstreamUnavailable &&
      error.status !== undefined && { status: error.status }),
  };
}

export async function run(): Promise<void> {
  const started = performance.now();
  const durationMs = () => Math.round(performance.now() - started);
  try {
    const report = await tick.run();
    for (const failure of report.failures) {
      logger.error('tick.incident_failed', {
        component: 'tick',
        issueKey: failure.issueKey,
        outcome: 'error',
        ...describe(failure.error),
      });
    }
    if (report.truncated) {
      // More incidents than one run takes: the oldest wait for a later run.
      logger.warn('tick.truncated', { component: 'tick', incidents: report.incidents });
    }
    logger.info('tick.completed', {
      component: 'tick',
      durationMs: durationMs(),
      outcome: !report.profile ? 'no_profile' : report.failures.length > 0 ? 'partial' : 'ok',
      incidents: report.incidents,
      escalated: report.escalated,
    });
  } catch (error) {
    // Scheduled triggers are not retried; the next run, five minutes on, catches up.
    logger.error('tick.failed', {
      component: 'tick',
      durationMs: durationMs(),
      outcome: 'error',
      ...describe(error),
    });
  }
}
