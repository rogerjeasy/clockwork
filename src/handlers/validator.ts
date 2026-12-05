import { createHash } from 'node:crypto';
import api from '@forge/api';
import sql from '@forge/sql';
import { createWorkflowAdapter } from '../adapters/jira/workflowAdapter';
import type { JiraRequest } from '../adapters/jira/request';
import { createForgeSqlClient } from '../adapters/sql/client';
import { createSqlIncidentStore } from '../adapters/sql/incidentStore';
import { createSqlProfileStore } from '../adapters/sql/profileStore';
import { BUILTIN_REGIMES } from '../domain/rules/builtin';
import { createLogger } from '../platform/logger';
import { createClosingGuard } from '../services/guard/closingGuard';
import { createWorkflowValidator } from '../services/guard/workflowValidator';

// Composition root for the `jira:workflowValidator` (F11, ADR-40). Jira calls it
// on every transition an admin added it to; it reads as the app, since the
// validator has no user session to act as (ARCHITECTURE.md §15).

// Well inside Forge's invocation limit, which the module reference does not
// state for validators, so Jira gets an answer rather than a timeout.
const DEADLINE_MS = 5_000;

const logger = createLogger();

/** Builds the guard on the first call, inside the validator's own failure handling. */
function buildGuard() {
  const http = { logger };
  const sha256 = (input: string) => createHash('sha256').update(input).digest('hex');
  const asApp: JiraRequest = (path, init) => api.asApp().requestJira(path, init);
  const client = createForgeSqlClient(sql);
  return createClosingGuard({
    jira: createWorkflowAdapter({ requestJira: asApp, http }),
    incidents: createSqlIncidentStore({ client, sha256 }),
    profiles: createSqlProfileStore({ client, sha256 }),
    regimes: BUILTIN_REGIMES,
    now: () => new Date().toISOString(),
    // unref: a pending deadline must not keep the invocation alive once answered.
    wait: (ms) =>
      new Promise((resolve) => {
        setTimeout(resolve, ms).unref();
      }),
    deadlineMs: DEADLINE_MS,
  });
}

export const run = createWorkflowValidator({ guard: buildGuard, logger });
