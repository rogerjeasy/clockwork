import { randomUUID } from 'node:crypto';
import { contracts } from '@clockwork/shared';
import api from '@forge/api';
import Resolver from '@forge/resolver';
import { createJiraRestAdapter } from '../adapters/jira/jiraRestAdapter';
import { createAuthorizer } from '../platform/capabilities';
import { createHandlerFactory } from '../platform/defineHandler';
import { createLogger } from '../platform/logger';
import { createIncidentService } from '../services/incident/getIncidentSummary';

// Composition root for the issue panel: dependencies are built once per
// function instance and injected, so nothing below this file touches Forge directly.
const logger = createLogger();
const jira = createJiraRestAdapter({
  requestJira: (path) => api.asUser().requestJira(path),
  http: { logger },
});
const incidents = createIncidentService({ jira });

const defineHandler = createHandlerFactory({
  logger,
  authorizer: createAuthorizer({
    // Enforced by Jira itself: the service reads the issue with asUser(), and Jira
    // answers 404 when the caller cannot browse it. Clockwork roles arrive with classification.
    'incident.view': () => Promise.resolve(true),
  }),
  newRequestId: randomUUID,
  now: () => performance.now(),
});

const getSummary = defineHandler({
  contract: contracts['v1.incident.getSummary'],
  capability: 'incident.view',
  scope: (ctx) => ({ issueKey: ctx.issueKey() }),
  run: ({ scope }) => incidents.getSummary(scope.issueKey),
});

const resolver = new Resolver();
resolver.define(contracts['v1.incident.getSummary'].key, getSummary);

export const handler = resolver.getDefinitions();
