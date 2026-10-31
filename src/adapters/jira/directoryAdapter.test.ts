import type { Route } from '@forge/api';
import { describe, expect, it, vi } from 'vitest';
import { PermissionError, UpstreamUnavailable } from '../../platform/errors';
import { instantRetries, jsonResponse } from '../../testing/http';
import type { ResponseLike } from '../http';
import { createJiraDirectoryAdapter } from './directoryAdapter';
import groupBulk from './fixtures/group-bulk.json';
import groupsPicker from './fixtures/groups-picker.json';
import roles from './fixtures/roles.json';

function adapter(response: ResponseLike) {
  const requestJira = vi.fn<(r: Route) => Promise<ResponseLike>>(() => Promise.resolve(response));
  return {
    directory: createJiraDirectoryAdapter({ requestJira, http: instantRetries() }),
    requestJira,
  };
}

describe('JiraDirectoryAdapter (F1.1 P3)', () => {
  it('searches groups by name, as the user', async () => {
    const { directory, requestJira } = adapter(jsonResponse(200, groupsPicker));
    await expect(directory.searchGroups('comp')).resolves.toEqual([
      { groupId: '276f955c-63d7-42c8-9520-92d01dca0625', name: 'compliance-team' },
      { groupId: '6e87dc72-4f1f-421f-9382-2fee8b652487', name: 'company-legal' },
    ]);
    expect(requestJira.mock.calls[0]?.[0].value).toBe(
      '/rest/api/3/groups/picker?query=comp&maxResults=20',
    );
  });

  it('lists the shared project roles, leaving out team-managed ones and the apps’ own role', async () => {
    const { directory, requestJira } = adapter(jsonResponse(200, roles));
    await expect(directory.projectRoles()).resolves.toEqual([
      {
        roleId: 10002,
        name: 'Administrators',
        description: 'A project role that represents administrators in a project',
      },
      {
        roleId: 10100,
        name: 'Compliance',
        description: 'Compliance owners of the project’s incidents'.replace('’', "'"),
      },
    ]);
    expect(requestJira.mock.calls[0]?.[0].value).toBe('/rest/api/3/role');
    const bare = adapter(jsonResponse(200, [{ id: 7, name: 'Legal' }]));
    await expect(bare.directory.projectRoles()).resolves.toEqual([
      { roleId: 7, name: 'Legal', description: '' },
    ]);
  });

  it('looks up the current names of mapped groups, in one call', async () => {
    const { directory, requestJira } = adapter(jsonResponse(200, groupBulk));
    const names = await directory.groupNames(['276f955c-63d7-42c8-9520-92d01dca0625', 'gone']);
    expect([...names]).toEqual([['276f955c-63d7-42c8-9520-92d01dca0625', 'compliance-team']]);
    expect(requestJira.mock.calls[0]?.[0].value).toBe(
      '/rest/api/3/group/bulk?groupId=276f955c-63d7-42c8-9520-92d01dca0625&groupId=gone&maxResults=50',
    );
    const none = adapter(jsonResponse(200, groupBulk));
    await expect(none.directory.groupNames([])).resolves.toEqual(new Map());
    expect(none.requestJira).not.toHaveBeenCalled();
  });

  it('passes Jira’s refusal on, and rejects an answer of another shape', async () => {
    await expect(adapter(jsonResponse(403, {})).directory.projectRoles()).rejects.toBeInstanceOf(
      PermissionError,
    );
    await expect(
      adapter(jsonResponse(200, { groups: 'x' })).directory.searchGroups('a'),
    ).rejects.toBeInstanceOf(UpstreamUnavailable);
  });
});
