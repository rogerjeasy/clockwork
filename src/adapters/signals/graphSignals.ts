import type { AwarenessSignal, SignalSource, SignalStrength } from '@clockwork/shared';
import { toUtcInstant } from '@clockwork/shared/time';
import { z } from 'zod';
import { NotFoundError, UpstreamUnavailable } from '../../platform/errors';
import type { SignalQuery, SignalReader, SourceRead } from '../../ports/awarenessSignals';
import { ensureOk, readJson, type ResponseLike } from '../http';
import { SOURCE_REASONS, unavailable } from './sourceErrors';
import { webLink } from './webLink';

// F13: the code activity linked to the incident, from the Teamwork Graph's
// curated queries (Preview), read as the user (`read:graph:issue:jira`,
// `read:graph:pull-request:external`, `read:graph:deployment:external`). A
// missing scope or connector answers empty, not an error. A linked pull
// request may be the change that caused the incident, so only a fix, revert or
// rollback says a person was already acting on it; everything else is context.

const SOURCES: readonly SignalSource[] = ['pull_request', 'deployment'];

const QUERY = `query clockworkAwarenessCode($id: ID!) {
  pullRequests: jiraWorkItemLinkedExternalPullRequests(id: $id, first: 25) {
    edges { node { __typename ... on ExternalPullRequest { id title displayName url createdAt status } } }
  }
  deployments: jiraWorkItemLinkedExternalDeployments(id: $id, first: 25) {
    edges { node { __typename ... on ExternalDeployment { id displayName url createdAt lastUpdatedAt state environment { displayName type } } } }
  }
}`;

const nodeList = <T extends z.ZodType>(node: T) =>
  z
    .object({
      edges: z
        .array(z.object({ node: node.nullable() }))
        .nullable()
        .optional(),
    })
    .nullable()
    .optional();
const pullRequestSchema = z.looseObject({
  id: z.string().optional(),
  title: z.string().nullable().optional(),
  displayName: z.string().nullable().optional(),
  url: z.string().nullable().optional(),
  createdAt: z.string().nullable().optional(),
  status: z.string().nullable().optional(),
});
const deploymentSchema = z.looseObject({
  id: z.string().optional(),
  displayName: z.string().nullable().optional(),
  url: z.string().nullable().optional(),
  createdAt: z.string().nullable().optional(),
  lastUpdatedAt: z.string().nullable().optional(),
  state: z.string().nullable().optional(),
  environment: z
    .looseObject({
      displayName: z.string().nullable().optional(),
      type: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
});
const answerSchema = z.object({
  data: z
    .object({ pullRequests: nodeList(pullRequestSchema), deployments: nodeList(deploymentSchema) })
    .nullable()
    .optional(),
  errors: z.array(z.looseObject({ message: z.string().optional() })).optional(),
});

const FIX = /\b(hot-?fix|fix|revert|roll-?back|mitigat\w*|patch)\b/i;

export interface GraphSignalsDeps {
  /** `api.asUser().requestTeamworkGraph`: the graph shows a person only what they may see. */
  readonly requestGraph: (
    query: string,
    variables: Record<string, unknown>,
  ) => Promise<ResponseLike>;
}

function instant(value: string | null | undefined): string | null {
  return value ? toUtcInstant(value) : null;
}

export function createGraphSignals(deps: GraphSignalsDeps): SignalReader {
  async function read(query: SignalQuery, cloudId: string): Promise<readonly SourceRead[]> {
    const id = `ari:cloud:jira:${cloudId}:issue/${query.issueId}`;
    const response = await deps.requestGraph(QUERY, { id });
    // 401/403 say the user may not read it, 404 that it is not there, like every other source.
    ensureOk(response);
    const body = answerSchema.safeParse(await readJson(response));
    if (!body.success)
      throw new UpstreamUnavailable(undefined, { retryable: false, cause: body.error });
    // Errors and no data: the graph will not answer this query here (a scope not
    // granted, the feature off for the site), which is the site, not a fault.
    if (!body.data.data) throw new NotFoundError(undefined, { cause: body.data.errors });
    const pullRequests = (body.data.data.pullRequests?.edges ?? []).flatMap(
      ({ node }): AwarenessSignal[] => {
        const at = instant(node?.createdAt);
        if (!node?.id || at === null) return [];
        const title = node.title ?? node.displayName ?? 'Pull request';
        const strength: SignalStrength = FIX.test(title) ? 'person' : 'context';
        return [
          {
            id: `pr:${node.id}`,
            source: 'pull_request',
            kind: 'pr.opened',
            strength,
            at,
            who: null,
            summary: `Pull request opened: ${title}`.slice(0, 300),
            link: webLink(node.url),
          },
        ];
      },
    );
    const deployments = (body.data.data.deployments?.edges ?? []).flatMap(
      ({ node }): AwarenessSignal[] => {
        const at = instant(node?.createdAt);
        if (!node?.id || at === null) return [];
        const rolledBack = node.state === 'ROLLED_BACK';
        const environment = node.environment?.displayName ?? node.environment?.type ?? '';
        return [
          {
            id: `deployment:${node.id}`,
            source: 'deployment',
            kind: 'deployment.started',
            // A rollback is someone acting on a fault they knew of, timed at the rollback.
            strength: rolledBack ? 'person' : 'context',
            at: rolledBack ? (instant(node.lastUpdatedAt) ?? at) : at,
            who: null,
            summary: [
              `${rolledBack ? 'Deployment rolled back' : 'Deployment'}${environment ? ` to ${environment}` : ''}`,
              node.displayName,
            ]
              .filter(Boolean)
              .join(': ')
              .slice(0, 300),
            link: webLink(node.url),
          },
        ];
      },
    );
    return [
      { source: 'pull_request', status: 'ok', signals: pullRequests },
      { source: 'deployment', status: 'ok', signals: deployments },
    ];
  }

  return {
    sources: SOURCES,
    async read(query) {
      if (query.cloudId === null) {
        return SOURCES.map((source) => ({
          source,
          status: 'unavailable',
          reason: SOURCE_REASONS.noSite,
          cause: 'failed',
        }));
      }
      try {
        return await read(query, query.cloudId);
      } catch (error) {
        return unavailable(SOURCES, error);
      }
    },
  };
}
