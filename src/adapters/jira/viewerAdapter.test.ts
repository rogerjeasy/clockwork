import { route, type Route } from '@forge/api';
import { describe, expect, it, vi } from 'vitest';
import { PermissionError, UpstreamUnavailable } from '../../platform/errors';
import type { ResponseLike } from '../http';
import { instantRetries, jsonResponse } from '../../testing/http';
import myself from './fixtures/myself-groups.json';
import serverInfo from './fixtures/server-info.json';
import { createViewerAdapter } from './viewerAdapter';

function adapterReturning(...responses: ResponseLike[]) {
  const requestJira = vi.fn<(r: Route) => Promise<ResponseLike>>();
  for (const r of responses) requestJira.mockResolvedValueOnce(r);
  return { viewer: createViewerAdapter({ requestJira, http: instantRetries() }), requestJira };
}

describe('ViewerAdapter.timeZone', () => {
  it('reads the caller’s time zone from their Jira profile', async () => {
    const { viewer, requestJira } = adapterReturning(jsonResponse(200, myself));
    await expect(viewer.timeZone()).resolves.toBe('Australia/Sydney');
    expect(requestJira.mock.calls[0]?.[0].value).toBe(route`/rest/api/3/myself`.value);
  });

  it('answers null when the profile keeps the site’s default', async () => {
    const withoutZone = Object.fromEntries(
      Object.entries(myself).filter(([key]) => key !== 'timeZone'),
    );
    const { viewer } = adapterReturning(jsonResponse(200, withoutZone));
    await expect(viewer.timeZone()).resolves.toBeNull();
  });

  it('maps a refused request to a permission error', async () => {
    const { viewer } = adapterReturning(jsonResponse(401, {}));
    await expect(viewer.timeZone()).rejects.toBeInstanceOf(PermissionError);
  });
});

describe('ViewerAdapter.siteUrl', () => {
  it('reads the site’s address, without a trailing slash', async () => {
    const { viewer, requestJira } = adapterReturning(jsonResponse(200, serverInfo));
    await expect(viewer.siteUrl()).resolves.toBe('https://your-domain.atlassian.net');
    expect(requestJira.mock.calls[0]?.[0].value).toBe(route`/rest/api/3/serverInfo`.value);
  });

  it('refuses an answer without an address', async () => {
    const { viewer } = adapterReturning(jsonResponse(200, { baseUrl: 'not a url' }));
    await expect(viewer.siteUrl()).rejects.toBeInstanceOf(UpstreamUnavailable);
  });
});
