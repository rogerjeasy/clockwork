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
import usersBulk from './fixtures/users-bulk.json';
import { createJiraRestAdapter } from './jiraRestAdapter';
import { instantRetries, jsonResponse } from '../../testing/http';

function adapterReturning(...responses: ResponseLike[]) {
  const requestJira = vi.fn<(r: Route) => Promise<ResponseLike>>();
  for (const r of responses) requestJira.mockResolvedValueOnce(r);
  const adapter = createJiraRestAdapter({
    requestJira,
    http: instantRetries(),
  });
  return { adapter, requestJira };
}

describe('JiraRestAdapter.getIssue', () => {
  it('asks Jira only for the fields it needs and returns created time in UTC', async () => {
    const { adapter, requestJira } = adapterReturning(jsonResponse(200, created));
    await expect(adapter.getIssue('INC-7')).resolves.toEqual({
      id: '10042',
      key: 'INC-7',
      summary: 'Card payments failing at checkout',
      projectKey: 'INC',
      createdAt: '2026-11-14T04:44:00.000Z',
      resolvedAt: null,
      secured: false,
      labels: [],
    });
    expect(requestJira.mock.calls[0]?.[0].value).toBe(
      route`/rest/api/3/issue/${'INC-7'}?fields=summary,created,project,resolutiondate,security,status,labels&properties=clockwork.drill`
        .value,
    );
  });

  it('reads the drill stamped on a drill’s incident, and ignores a malformed one', async () => {
    const stamped = adapterReturning(
      jsonResponse(200, { ...created, properties: { 'clockwork.drill': { drillId: 'drill-1' } } }),
    );
    await expect(stamped.adapter.getIssue('INC-7')).resolves.toMatchObject({ drillId: 'drill-1' });
    const malformed = adapterReturning(
      jsonResponse(200, { ...created, properties: { 'clockwork.drill': 'yes' } }),
    );
    expect(await malformed.adapter.getIssue('INC-7')).not.toHaveProperty('drillId');
  });

  it('reads the labels, which mark an incident Drill Mode created', async () => {
    const { adapter } = adapterReturning(
      jsonResponse(200, { ...created, fields: { ...created.fields, labels: ['clockwork-drill'] } }),
    );
    await expect(adapter.getIssue('INC-7')).resolves.toMatchObject({ labels: ['clockwork-drill'] });
  });

  it('says when the incident has an issue security level, which narrows who may see it', async () => {
    const { adapter } = adapterReturning(
      jsonResponse(200, {
        ...created,
        fields: { ...created.fields, security: { id: '10001', name: 'Major incidents' } },
      }),
    );
    await expect(adapter.getIssue('INC-7')).resolves.toMatchObject({ secured: true });
  });

  it('says whether the incident sits in a Done status (F11 soft guard)', async () => {
    const status = (key: string) => ({ name: 'Any', statusCategory: { id: 3, key } });
    const { adapter } = adapterReturning(
      jsonResponse(200, { ...created, fields: { ...created.fields, status: status('done') } }),
      jsonResponse(200, { ...created, fields: { ...created.fields, status: status('new') } }),
    );
    await expect(adapter.getIssue('INC-7')).resolves.toMatchObject({ done: true });
    await expect(adapter.getIssue('INC-7')).resolves.toMatchObject({ done: false });
  });

  it('reads when the incident was resolved, in UTC, so its duration stops there', async () => {
    const { adapter } = adapterReturning(
      jsonResponse(200, {
        ...created,
        fields: { ...created.fields, resolutiondate: '2026-11-14T06:44:00.000+0100' },
      }),
    );
    await expect(adapter.getIssue('INC-7')).resolves.toMatchObject({
      resolvedAt: '2026-11-14T05:44:00.000Z',
    });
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
      jsonResponse(200, {
        id: '10042',
        key: 'INC-7',
        fields: { created: '2026-11-14T05:44:00.000', project: { key: 'INC' } },
      }),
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

describe('JiraRestAdapter.getUsers', () => {
  it('returns display names for the account ids, read in one bulk call', async () => {
    const { adapter, requestJira } = adapterReturning(jsonResponse(200, usersBulk));
    await expect(
      adapter.getUsers(['5b10a2844c20165700ede21g', '5b10ac8d82e05b22cc7d4ef5']),
    ).resolves.toEqual([
      { accountId: '5b10a2844c20165700ede21g', displayName: 'Mia Krystof' },
      { accountId: '5b10ac8d82e05b22cc7d4ef5', displayName: 'Priya Varga' },
    ]);
    expect(requestJira.mock.calls[0]?.[0].value).toBe(
      '/rest/api/3/user/bulk?maxResults=50&accountId=5b10a2844c20165700ede21g&accountId=5b10ac8d82e05b22cc7d4ef5',
    );
  });

  it('makes no call for an empty list and asks once per batch of 50', async () => {
    const empty = adapterReturning();
    await expect(empty.adapter.getUsers([])).resolves.toEqual([]);
    expect(empty.requestJira).not.toHaveBeenCalled();
    const page = { values: [] };
    const many = adapterReturning(jsonResponse(200, page), jsonResponse(200, page));
    await many.adapter.getUsers(Array.from({ length: 51 }, (_, i) => `acc-${String(i)}`));
    expect(many.requestJira).toHaveBeenCalledTimes(2);
  });

  it('drops duplicate ids before asking', async () => {
    const { adapter, requestJira } = adapterReturning(jsonResponse(200, { values: [] }));
    await adapter.getUsers(['a', 'a']);
    expect(requestJira.mock.calls[0]?.[0].value).toBe(
      '/rest/api/3/user/bulk?maxResults=50&accountId=a',
    );
  });

  it('rejects a body that does not match what Jira documents', async () => {
    const { adapter } = adapterReturning(jsonResponse(200, { values: [{ accountId: 1 }] }));
    await expect(adapter.getUsers(['a'])).rejects.toBeInstanceOf(UpstreamUnavailable);
  });
});
