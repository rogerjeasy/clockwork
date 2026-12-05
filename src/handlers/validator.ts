import { createHash } from 'node:crypto';
import api from '@forge/api';
import sql from '@forge/sql';
import { z } from 'zod';
import { createWorkflowAdapter } from '../adapters/jira/workflowAdapter';
import type { JiraRequest } from '../adapters/jira/request';
import { createForgeSqlClient } from '../adapters/sql/client';
import { createSqlIncidentStore } from '../adapters/sql/incidentStore';
import { createSqlProfileStore } from '../adapters/sql/profileStore';
import { BUILTIN_REGIMES } from '../domain/rules/builtin';
import { createLogger, errorFields } from '../platform/logger';
import { createClosingGuard } from '../services/guard/closingGuard';

// Composition root for the `jira:workflowValidator` (F11, ADR-40). Jira calls it
// on every transition an admin added it to; it reads as the app, since the
// validator has no user session to act as (ARCHITECTURE.md §15).
const logger = createLogger();
const http = { logger };
const sha256 = (input: string) => createHash('sha256').update(input).digest('hex');
const asApp: JiraRequest = (path, init) => api.asApp().requestJira(path, init);
const sqlClient = createForgeSqlClient(sql);

// Well inside the platform's invocation limit, so Jira gets an answer, not a timeout.
const DEADLINE_MS = 10_000;

const guard = createClosingGuard({
  jira: createWorkflowAdapter({ requestJira: asApp, http }),
  incidents: createSqlIncidentStore({ client: sqlClient, sha256 }),
  profiles: createSqlProfileStore({ client: sqlClient, sha256 }),
  regimes: BUILTIN_REGIMES,
  now: () => new Date().toISOString(),
  // unref: a pending deadline must not keep the invocation alive once answered.
  wait: (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms).unref();
    }),
  deadlineMs: DEADLINE_MS,
});

// The validator's arguments, as the module reference documents them; the rest is ignored.
const argsSchema = z.object({
  issue: z.object({ id: z.string().regex(/^\d+$/), key: z.string().max(255) }),
  transition: z.object({ to: z.object({ id: z.string().regex(/^\d+$/) }) }),
});

/** The answer Jira expects: whether the transition may go ahead, and why not. */
export interface ValidatorResult {
  readonly result: boolean;
  readonly errorMessage?: string;
}

export async function run(args: unknown): Promise<ValidatorResult> {
  const started = performance.now();
  const base = { component: 'workflow-guard' };
  const durationMs = () => Math.round(performance.now() - started);
  const parsed = argsSchema.safeParse(args);
  if (!parsed.success) {
    // Never lock a team out because Jira sent something unexpected (ADR-40).
    logger.error('guard.unreadable_args', { ...base, outcome: 'allowed', errorName: 'ZodError' });
    return { result: true };
  }
  const { issue, transition } = parsed.data;
  const answer = await guard.check({ issueId: issue.id, toStatusId: transition.to.id });
  const fields = { ...base, issueKey: issue.key, durationMs: durationMs() };
  if (answer.allowed) {
    if (answer.reason === 'unavailable') {
      logger.error('guard.failed_open', {
        ...fields,
        outcome: 'allowed',
        ...errorFields(answer.error),
      });
    } else if (answer.reason === 'timed_out') {
      logger.error('guard.failed_open', { ...fields, outcome: 'allowed', errorName: 'Timeout' });
    } else {
      logger.info('guard.checked', { ...fields, outcome: answer.reason });
    }
    return { result: true };
  }
  logger.info('guard.checked', { ...fields, outcome: 'blocked' });
  return { result: false, errorMessage: answer.message };
}
