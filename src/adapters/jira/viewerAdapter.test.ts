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

  const withoutZone = Object.fromEntries(
    Object.entries(myself).filter(([key]) => key !== 'timeZone'),
  );

  it('falls back to the site’s default zone when the profile keeps it', async () => {
    const { viewer, requestJira } = adapterReturning(
      jsonResponse(200, withoutZone),
      jsonResponse(200, { ...serverInfo, serverTimeZone: 'Europe/Warsaw' }),
    );
    await expect(viewer.timeZone()).resolves.toBe('Europe/Warsaw');
    expect(requestJira.mock.calls[1]?.[0].value).toBe(route`/rest/api/3/serverInfo`.value);
  });

  it('answers null when neither the profile nor the site names a zone', async () => {
    const noZone = Object.fromEntries(
      Object.entries(serverInfo).filter(([key]) => key !== 'serverTimeZone'),
    );
    const { viewer } = adapterReturning(jsonResponse(200, withoutZone), jsonResponse(200, noZone));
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

describe('ViewerAdapter.canComment', () => {
  it('asks Jira, as the caller, whether they may comment on this issue', async () => {
    const { viewer, requestJira } = adapterReturning(
      jsonResponse(200, { permissions: { ADD_COMMENTS: { havePermission: true } } }),
    );
    await expect(viewer.canComment('INC-7')).resolves.toBe(true);
    expect(requestJira.mock.calls[0]?.[0].value).toBe(
      route`/rest/api/3/mypermissions?issueKey=${'INC-7'}&permissions=ADD_COMMENTS`.value,
    );
  });

  it('answers false when Jira says they may not', async () => {
    const { viewer } = adapterReturning(
      jsonResponse(200, { permissions: { ADD_COMMENTS: { havePermission: false } } }),
    );
    await expect(viewer.canComment('INC-7')).resolves.toBe(false);
  });
});
