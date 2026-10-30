import { route, type Route } from '@forge/api';
import { describe, expect, it, vi } from 'vitest';
import {
  NotFoundError,
  PermissionError,
  RateLimited,
  UpstreamUnavailable,
} from '../../platform/errors';
import type { ResponseLike } from '../http';
import created from './fixtures/issue-created.json';
import malformed from './fixtures/issue-malformed.json';
import { createJiraRestAdapter } from './jiraRestAdapter';

function jsonResponse(status: number, body: unknown): ResponseLike {
  return {
    status,
    ok: status < 300,
    headers: { get: () => null },
    json: () => Promise.resolve(body),
  };
}

function adapterReturning(...responses: ResponseLike[]) {
  const requestJira = vi.fn<(r: Route) => Promise<ResponseLike>>();
  for (const r of responses) requestJira.mockResolvedValueOnce(r);
  const adapter = createJiraRestAdapter({
    requestJira,
    http: {
      sleep: () => Promise.resolve(),
      random: () => 0,
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    },
  });
  return { adapter, requestJira };
}

describe('JiraRestAdapter.getIssue', () => {
  it('asks Jira only for the fields it needs and returns created time in UTC', async () => {
    const { adapter, requestJira } = adapterReturning(jsonResponse(200, created));
    await expect(adapter.getIssue('INC-7')).resolves.toEqual({
      key: 'INC-7',
      createdAt: '2026-11-14T04:44:00.000Z',
    });
    expect(requestJira.mock.calls[0]?.[0].value).toBe(
      route`/rest/api/3/issue/${'INC-7'}?fields=created`.value,
    );
  });

  it('treats a 404 as not found (Jira also answers 404 when the user cannot see the issue)', async () => {
    const { adapter } = adapterReturning(
      jsonResponse(404, { errorMessages: ['Issue does not exist'] }),
    );
    await expect(adapter.getIssue('INC-7')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('treats a 403 as a permission error', async () => {
    const { adapter } = adapterReturning(jsonResponse(403, {}));
    await expect(adapter.getIssue('INC-7')).rejects.toBeInstanceOf(PermissionError);
  });

  it('rejects a response body that does not match what Jira documents', async () => {
    const { adapter } = adapterReturning(jsonResponse(200, malformed));
    await expect(adapter.getIssue('INC-7')).rejects.toBeInstanceOf(UpstreamUnavailable);
  });

  it('rejects a created time without an offset, because its zone would be a guess', async () => {
    const { adapter } = adapterReturning(
      jsonResponse(200, { key: 'INC-7', fields: { created: '2026-11-14T05:44:00.000' } }),
    );
    await expect(adapter.getIssue('INC-7')).rejects.toBeInstanceOf(UpstreamUnavailable);
  });

  it('treats a body that is not JSON (an HTML error page) as Jira being unavailable', async () => {
    const html: ResponseLike = {
      status: 200,
      ok: true,
      headers: { get: () => null },
      json: () => Promise.reject(new SyntaxError('Unexpected token <')),
    };
    const { adapter } = adapterReturning(html);
    await expect(adapter.getIssue('INC-7')).rejects.toBeInstanceOf(UpstreamUnavailable);
  });

  it('gives up with RateLimited when Jira keeps answering 429', async () => {
    const limited = jsonResponse(429, {});
    const { adapter, requestJira } = adapterReturning(limited, limited, limited);
    await expect(adapter.getIssue('INC-7')).rejects.toBeInstanceOf(RateLimited);
    expect(requestJira).toHaveBeenCalledTimes(3);
  });

  it('gives up with a retryable UpstreamUnavailable when Jira keeps failing', async () => {
    const down = jsonResponse(503, {});
    const { adapter } = adapterReturning(down, down, down);
    await expect(adapter.getIssue('INC-7')).rejects.toMatchObject({
      code: 'UPSTREAM_UNAVAILABLE',
      retryable: true,
    });
  });

  it('retries a transient 503 and then succeeds', async () => {
    const { adapter, requestJira } = adapterReturning(
      jsonResponse(503, {}),
      jsonResponse(200, created),
    );
    await expect(adapter.getIssue('INC-7')).resolves.toMatchObject({ key: 'INC-7' });
    expect(requestJira).toHaveBeenCalledTimes(2);
  });
});
