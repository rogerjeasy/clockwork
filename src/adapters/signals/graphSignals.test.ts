import { describe, expect, it, vi } from 'vitest';
import { NotFoundError, PermissionError } from '../../platform/errors';
import type { SignalQuery } from '../../ports/awarenessSignals';
import { jsonResponse } from '../../testing/http';
import type { ResponseLike } from '../http';
import { createGraphSignals, type GraphSignalsDeps } from './graphSignals';
import { SOURCE_REASONS } from './sourceErrors';

const QUERY: SignalQuery = {
  issueId: '10050',
  issueKey: 'INC-7',
  summary: 'Payments down',
  createdAt: '2026-12-05T10:00:00.000Z',
  cloudId: 'cloud-1',
  siteUrl: 'https://example.atlassian.net',
  serviceNames: ['payments-api'],
  now: '2026-12-05T12:00:00.000Z',
};

type RequestGraph = GraphSignalsDeps['requestGraph'];

function reader(response: ResponseLike) {
  const requestGraph = vi.fn<RequestGraph>().mockResolvedValue(response);
  return { signals: createGraphSignals({ requestGraph }), requestGraph };
}

const edges = (...nodes: unknown[]) => ({ edges: nodes.map((node) => ({ node })) });

const unavailableBoth = (reason: string, cause = 'failed') => [
  { source: 'pull_request', status: 'unavailable', reason, cause },
  { source: 'deployment', status: 'unavailable', reason, cause },
];

describe('createGraphSignals', () => {
  it('names the sources it answers for', () => {
    expect(reader(jsonResponse(200, {})).signals.sources).toEqual(['pull_request', 'deployment']);
  });

  it('answers both sources unavailable without asking when the site is unknown', async () => {
    const { signals, requestGraph } = reader(jsonResponse(200, {}));
    await expect(signals.read({ ...QUERY, cloudId: null })).resolves.toEqual(
      unavailableBoth(SOURCE_REASONS.noSite),
    );
    expect(requestGraph).not.toHaveBeenCalled();
  });

  it('reads the linked pull requests: a fix or revert says a person acted, others are context', async () => {
    const { signals, requestGraph } = reader(
      jsonResponse(200, {
        data: {
          pullRequests: edges(
            {
              id: 'pr-1',
              title: 'Hotfix: retry payments',
              url: 'https://git.example/pr/1',
              createdAt: '2026-12-05T09:30:00.000+01:00',
            },
            { id: 'pr-2', title: 'Add dashboards', createdAt: '2026-12-05T08:00:00.000Z' },
            {
              id: 'pr-3',
              title: null,
              displayName: 'Revert "bump client"',
              createdAt: '2026-12-05T09:00:00.000Z',
            },
            { id: 'pr-4', createdAt: '2026-12-05T09:10:00.000Z' },
            { title: 'no id', createdAt: '2026-12-05T09:00:00.000Z' },
            { id: 'pr-6', title: 'no time', createdAt: null },
            null,
          ),
          deployments: null,
        },
      }),
    );
    const result = await signals.read(QUERY);
    expect(requestGraph).toHaveBeenCalledWith(expect.stringContaining('clockworkAwarenessCode'), {
      id: 'ari:cloud:jira:cloud-1:issue/10050',
    });
    expect(result).toEqual([
      {
        source: 'pull_request',
        status: 'ok',
        signals: [
          {
            id: 'pr:pr-1',
            source: 'pull_request',
            kind: 'pr.opened',
            strength: 'person',
            at: '2026-12-05T08:30:00.000Z',
            who: null,
            summary: 'Pull request opened: Hotfix: retry payments',
            link: 'https://git.example/pr/1',
          },
          {
            id: 'pr:pr-2',
            source: 'pull_request',
            kind: 'pr.opened',
            strength: 'context',
            at: '2026-12-05T08:00:00.000Z',
            who: null,
            summary: 'Pull request opened: Add dashboards',
            link: null,
          },
          expect.objectContaining({
            id: 'pr:pr-3',
            strength: 'person',
            summary: 'Pull request opened: Revert "bump client"',
          }),
          expect.objectContaining({
            id: 'pr:pr-4',
            strength: 'context',
            summary: 'Pull request opened: Pull request',
          }),
        ],
      },
      { source: 'deployment', status: 'ok', signals: [] },
    ]);
  });

  it('reads the linked deployments, timing a rollback when it happened', async () => {
    const { signals } = reader(
      jsonResponse(200, {
        data: {
          pullRequests: { edges: null },
          deployments: edges(
            {
              id: 'd-1',
              displayName: 'payments #41',
              url: 'https://ci.example/d/1',
              createdAt: '2026-12-05T07:00:00.000Z',
              lastUpdatedAt: '2026-12-05T09:20:00.000Z',
              state: 'ROLLED_BACK',
              environment: { displayName: 'Production', type: 'production' },
            },
            {
              id: 'd-2',
              displayName: 'payments #40',
              createdAt: '2026-12-05T06:00:00.000Z',
              lastUpdatedAt: null,
              state: 'ROLLED_BACK',
              environment: { displayName: null, type: 'staging' },
            },
            {
              id: 'd-3',
              createdAt: '2026-12-05T05:00:00.000Z',
              state: 'SUCCESSFUL',
              environment: null,
            },
            { id: 'd-4', createdAt: 'not a time' },
          ),
        },
      }),
    );
    const [pullRequests, deployments] = await signals.read(QUERY);
    expect(pullRequests).toEqual({ source: 'pull_request', status: 'ok', signals: [] });
    expect(deployments).toEqual({
      source: 'deployment',
      status: 'ok',
      signals: [
        {
          id: 'deployment:d-1',
          source: 'deployment',
          kind: 'deployment.started',
          strength: 'person',
          at: '2026-12-05T09:20:00.000Z',
          who: null,
          summary: 'Deployment rolled back to Production: payments #41',
          link: 'https://ci.example/d/1',
        },
        {
          id: 'deployment:d-2',
          source: 'deployment',
          kind: 'deployment.started',
          strength: 'person',
          at: '2026-12-05T06:00:00.000Z',
          who: null,
          summary: 'Deployment rolled back to staging: payments #40',
          link: null,
        },
        {
          id: 'deployment:d-3',
          source: 'deployment',
          kind: 'deployment.started',
          strength: 'context',
          at: '2026-12-05T05:00:00.000Z',
          who: null,
          summary: 'Deployment',
          link: null,
        },
      ],
    });
  });

  it('answers empty when the graph has no linked code', async () => {
    const { signals } = reader(jsonResponse(200, { data: {} }));
    await expect(signals.read(QUERY)).resolves.toEqual([
      { source: 'pull_request', status: 'ok', signals: [] },
      { source: 'deployment', status: 'ok', signals: [] },
    ]);
  });

  it.each([
    [403, SOURCE_REASONS.permission, 'not_on_site'],
    [404, SOURCE_REASONS.notConnected, 'not_on_site'],
    [500, SOURCE_REASONS.unreachable, 'failed'],
  ])(
    'answers both sources unavailable when the graph answers %i',
    async (status, reason, cause) => {
      const { signals } = reader(jsonResponse(status, {}));
      await expect(signals.read(QUERY)).resolves.toEqual(unavailableBoth(reason, cause));
    },
  );

  it('answers both sources as not on this site when the graph answers errors without data', async () => {
    const { signals } = reader(
      jsonResponse(200, { data: null, errors: [{ message: 'field not found' }] }),
    );
    await expect(signals.read(QUERY)).resolves.toEqual(
      unavailableBoth(SOURCE_REASONS.notConnected, 'not_on_site'),
    );
  });

  it('answers both sources unreachable when the answer is malformed', async () => {
    const { signals } = reader(jsonResponse(200, { data: { pullRequests: { edges: 'x' } } }));
    await expect(signals.read(QUERY)).resolves.toEqual(unavailableBoth(SOURCE_REASONS.unreachable));
  });

  it('answers both sources unreachable when the body is not JSON', async () => {
    const { signals } = reader({
      status: 200,
      ok: true,
      headers: { get: () => null },
      json: () => Promise.reject(new SyntaxError('Unexpected token <')),
    });
    await expect(signals.read(QUERY)).resolves.toEqual(unavailableBoth(SOURCE_REASONS.unreachable));
  });

  it.each([
    [new PermissionError(), SOURCE_REASONS.permission, 'not_on_site'],
    [new NotFoundError(), SOURCE_REASONS.notConnected, 'not_on_site'],
  ])('answers the reason a refused request gives', async (error, reason, cause) => {
    const requestGraph = vi.fn<RequestGraph>().mockRejectedValue(error);
    const signals = createGraphSignals({ requestGraph });
    await expect(signals.read(QUERY)).resolves.toEqual(unavailableBoth(reason, cause));
  });
});
