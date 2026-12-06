import type { Route } from '@forge/api';
import { describe, expect, it, vi } from 'vitest';
import { PermissionError, UpstreamUnavailable } from '../../platform/errors';
import { instantRetries, jsonResponse } from '../../testing/http';
import type { ResponseLike } from '../http';
import fields from './fixtures/fields.json';
import empty from './fixtures/issue-organizations-empty.json';
import named from './fixtures/issue-organizations.json';
import organization from './fixtures/organization.json';
import noUsers from './fixtures/organization-users-empty.json';
import orgs from './fixtures/servicedesk-organizations.json';
import twoDesks from './fixtures/servicedesks-two.json';
import { createOrganizationsAdapter } from './organizationsAdapter';

function adapterReturning(...responses: ResponseLike[]) {
  const requestJira = vi.fn<(r: Route) => Promise<ResponseLike>>();
  for (const r of responses) requestJira.mockResolvedValueOnce(r);
  let now = 0;
  const adapter = createOrganizationsAdapter({
    requestJira,
    http: instantRetries(),
    now: () => now,
    fieldTtlMs: 60_000,
  });
  return {
    adapter,
    paths: () => requestJira.mock.calls.map(([path]) => path.value),
    // The init a call was sent with; the typed fake names only the route.
    inits: () => requestJira.mock.calls.map((call) => (call as unknown[])[1]),
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe('OrganizationsAdapter.all (F1.2 C7)', () => {
  it('lists the site’s organisations, page by page, sorted by name', async () => {
    const page = (values: { id: string; name: string }[], isLastPage: boolean) =>
      jsonResponse(200, { ...orgs, isLastPage, values });
    const { adapter, paths } = adapterReturning(
      page([{ id: '9', name: 'Zeta Ltd' }], false),
      page([{ id: '4', name: 'Acme Ltd' }], true),
    );
    await expect(adapter.all()).resolves.toEqual([
      { id: '4', name: 'Acme Ltd' },
      { id: '9', name: 'Zeta Ltd' },
    ]);
    expect(paths()).toEqual([
      '/rest/servicedeskapi/organization?start=0&limit=50',
      '/rest/servicedeskapi/organization?start=50&limit=50',
    ]);
  });

  it('reads the recorded answer', async () => {
    const { adapter } = adapterReturning(jsonResponse(200, orgs));
    await expect(adapter.all()).resolves.toEqual([{ id: '4', name: 'Acme Ltd' }]);
  });
});

describe('OrganizationsAdapter.onIssue', () => {
  it('finds the Organizations field by its type, then reads only that field', async () => {
    const { adapter, paths } = adapterReturning(
      jsonResponse(200, fields),
      jsonResponse(200, named),
    );
    await expect(adapter.onIssue('INC-1')).resolves.toEqual([{ id: '4', name: 'Acme Ltd' }]);
    expect(paths()).toEqual([
      '/rest/api/3/field',
      '/rest/api/3/issue/INC-1?fields=customfield_10002',
    ]);
  });

  it('reads an empty field as no organisations', async () => {
    const { adapter } = adapterReturning(jsonResponse(200, fields), jsonResponse(200, empty));
    await expect(adapter.onIssue('INC-1')).resolves.toEqual([]);
  });

  it('reads an unset field as no organisations', async () => {
    const { adapter } = adapterReturning(
      jsonResponse(200, fields),
      jsonResponse(200, { id: '10001', key: 'INC-1', fields: {} }),
    );
    await expect(adapter.onIssue('INC-1')).resolves.toEqual([]);
  });

  it('answers none without reading the issue on a site with no Organizations field', async () => {
    const { adapter, paths } = adapterReturning(jsonResponse(200, [fields[0]]));
    await expect(adapter.onIssue('INC-1')).resolves.toEqual([]);
    expect(paths()).toEqual(['/rest/api/3/field']);
  });

  it('remembers the field id for an hour, so a panel open costs one request', async () => {
    const { adapter, paths, advance } = adapterReturning(
      jsonResponse(200, fields),
      jsonResponse(200, named),
      jsonResponse(200, named),
      jsonResponse(200, fields),
      jsonResponse(200, named),
    );
    await adapter.onIssue('INC-1');
    advance(59_999);
    await adapter.onIssue('INC-1');
    advance(1);
    await adapter.onIssue('INC-1');
    expect(paths().filter((path) => path === '/rest/api/3/field')).toHaveLength(2);
  });

  it('accepts organisation ids sent as numbers too', async () => {
    const { adapter } = adapterReturning(
      jsonResponse(200, fields),
      jsonResponse(200, { fields: { customfield_10002: [{ id: 9, name: 'Globex' }] } }),
    );
    await expect(adapter.onIssue('INC-1')).resolves.toEqual([{ id: '9', name: 'Globex' }]);
  });

  it('refuses a field value it does not recognise rather than guess', async () => {
    const { adapter } = adapterReturning(
      jsonResponse(200, fields),
      jsonResponse(200, { fields: { customfield_10002: 'Acme' } }),
    );
    await expect(adapter.onIssue('INC-1')).rejects.toBeInstanceOf(UpstreamUnavailable);
  });

  it('refuses a field list it does not recognise', async () => {
    const { adapter } = adapterReturning(jsonResponse(200, { fields: [] }));
    await expect(adapter.onIssue('INC-1')).rejects.toBeInstanceOf(UpstreamUnavailable);
  });

  it('passes on a refusal from Jira', async () => {
    const { adapter } = adapterReturning(jsonResponse(200, fields), jsonResponse(403, {}));
    await expect(adapter.onIssue('INC-1')).rejects.toBeInstanceOf(PermissionError);
  });

  it('passes on a refusal of the field list', async () => {
    const { adapter } = adapterReturning(jsonResponse(403, {}));
    await expect(adapter.onIssue('INC-1')).rejects.toBeInstanceOf(PermissionError);
  });
});

describe('OrganizationsAdapter.usage (F12, ADR-38)', () => {
  const requests = (ids: string[]) => jsonResponse(200, { issues: ids.map((id) => ({ id })) });

  it('says whether people, another service desk or requests use an organisation', async () => {
    const { adapter, paths } = adapterReturning(
      jsonResponse(200, organization),
      jsonResponse(200, noUsers),
      jsonResponse(200, twoDesks),
      jsonResponse(200, orgs),
      requests(['10051', '10090']),
    );
    await expect(adapter.usage('4', '1')).resolves.toEqual({
      members: false,
      otherDesks: true,
      requestIds: ['10051', '10090'],
    });
    expect(paths()).toEqual([
      '/rest/servicedeskapi/organization/4',
      '/rest/servicedeskapi/organization/4/user?start=0&limit=1',
      '/rest/servicedeskapi/servicedesk?start=0&limit=50',
      '/rest/servicedeskapi/servicedesk/2/organization?start=0&limit=50',
      '/rest/api/3/search/jql',
    ]);
  });

  it('counts a member, finds no other desk, and answers gone for a deleted organisation', async () => {
    const member = { ...noUsers, size: 1, values: [{ accountId: 'c-1' }] };
    const oneDesk = { ...twoDesks, values: twoDesks.values.slice(0, 1) };
    await expect(
      adapterReturning(
        jsonResponse(200, organization),
        jsonResponse(200, member),
        jsonResponse(200, oneDesk),
        requests([]),
      ).adapter.usage('4', '1'),
    ).resolves.toEqual({ members: true, otherDesks: false, requestIds: [] });
    await expect(adapterReturning(jsonResponse(404, {})).adapter.usage('4', '1')).resolves.toBe(
      'gone',
    );
    await expect(
      adapterReturning(jsonResponse(403, {})).adapter.usage('4', '1'),
    ).rejects.toBeInstanceOf(PermissionError);
  });
});

describe('OrganizationsAdapter.deleteOrganization (F12)', () => {
  const noContent = { ...jsonResponse(204, null), ok: true };

  it('deletes an organisation the demo created', async () => {
    const { adapter, paths, inits } = adapterReturning(noContent);
    await expect(adapter.deleteOrganization('7')).resolves.toBe('deleted');
    expect(paths()).toEqual(['/rest/servicedeskapi/organization/7']);
    // The service desk API answers 415 to a DELETE without a JSON content type,
    // body or not (probed on a JSM site, 6 Dec 2026); it is sent with no body.
    expect(inits()[0]).toEqual({
      method: 'DELETE',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    });
  });

  it('answers gone for one that no longer exists, and passes on a refusal', async () => {
    await expect(
      adapterReturning(jsonResponse(404, {})).adapter.deleteOrganization('7'),
    ).resolves.toBe('gone');
    await expect(
      adapterReturning(jsonResponse(403, {})).adapter.deleteOrganization('7'),
    ).rejects.toBeInstanceOf(PermissionError);
  });
});
