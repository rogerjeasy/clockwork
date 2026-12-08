import api from '@forge/api';
import { createIssuePropertyAdapter } from '../adapters/jira/issuePropertyAdapter';
import { createJiraRestAdapter } from '../adapters/jira/jiraRestAdapter';
import type { JiraRequest } from '../adapters/jira/request';
import { createSqlIncidentStore } from '../adapters/sql/incidentStore';
import { createSqlJqlWriteLog } from '../adapters/sql/jqlWriteLog';
import { createSqlProfileStore } from '../adapters/sql/profileStore';
import type { SqlClient } from '../adapters/sql/client';
import { BUILTIN_REGIMES } from '../domain/rules/builtin';
import type { Hasher } from '../domain/evidence/chain';
import type { Logger } from '../platform/logger';
import { createJqlSync, type JqlSync } from '../services/jql/jqlSync';

export interface JqlCompositionDeps {
  readonly client: SqlClient;
  readonly logger: Logger;
  readonly sha256: Hasher;
  readonly now: () => string;
}

/**
 * Clockwork's state in JQL (ADR-46), for every composition whose changes or
 * runs move it: the panel and the agent, the demo seed and the tick. Jira is
 * read and written as the app (ARCHITECTURE.md §15, "Write the incident's JQL
 * state"), whoever took the action, since the property is Clockwork's own.
 */
export function createJql(deps: JqlCompositionDeps): JqlSync {
  const asApp: JiraRequest = (path, init) => api.asApp().requestJira(path, init);
  const http = { logger: deps.logger };
  return createJqlSync({
    incidents: createSqlIncidentStore({ client: deps.client, sha256: deps.sha256 }),
    profiles: createSqlProfileStore({ client: deps.client, sha256: deps.sha256 }),
    jira: createJiraRestAdapter({ requestJira: asApp, http }),
    writer: createIssuePropertyAdapter({ requestJira: asApp, http }),
    log: createSqlJqlWriteLog({ client: deps.client, now: deps.now }),
    regimes: BUILTIN_REGIMES,
    now: deps.now,
    sha256: deps.sha256,
    logger: deps.logger,
  });
}
