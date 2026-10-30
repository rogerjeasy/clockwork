import { route, type Route } from '@forge/api';
import { describe, expect, it, vi } from 'vitest';
import { NotFoundError, UpstreamUnavailable } from '../../platform/errors';
import { instantRetries, jsonResponse } from '../../testing/http';
import type { ResponseLike } from '../http';
import { createJiraAccessAdapter } from './accessAdapter';
import projectAdmin from './fixtures/mypermissions-project-admin.json';

function adapter(response: ResponseLike) {
  const requestJira = vi.fn<(r: Route) => Promise<ResponseLike>>(() => Promise.resolve(response));
  return { access: createJiraAccessAdapter({ requestJira, http: instantRetries() }), requestJira };
}

const withPermissions = (projectAdminHas: boolean, jiraAdminHas: boolean) => ({
  permissions: {
    ADMINISTER_PROJECTS: {
      ...projectAdmin.permissions.ADMINISTER_PROJECTS,
      havePermission: projectAdminHas,
    },
    ADMINISTER: { ...projectAdmin.permissions.ADMINISTER, havePermission: jiraAdminHas },
  },
});

describe('JiraAccessAdapter (design D6: project admins act for unmapped roles)', () => {
  it('asks Jira, as the user, for both admin permissions in one call', async () => {
    const { access, requestJira } = adapter(jsonResponse(200, projectAdmin));
    await access.forProject({ accountId: 'acc-1', projectKey: 'INC' });
    expect(requestJira.mock.calls[0]?.[0].value).toBe(
      route`/rest/api/3/mypermissions?projectKey=${'INC'}&permissions=ADMINISTER_PROJECTS,ADMINISTER`
        .value,
    );
  });

  it('gives a project admin the deciding roles while no roles are mapped', async () => {
    const { access } = adapter(jsonResponse(200, projectAdmin));
    await expect(access.forProject({ accountId: 'acc-1', projectKey: 'INC' })).resolves.toEqual({
      roles: ['compliance', 'legal', 'dpo'],
      source: 'project_admin',
      jiraAdmin: false,
    });
  });

  it('gives everyone else no Clockwork role, but reports a Jira admin as such', async () => {
    const { access } = adapter(jsonResponse(200, withPermissions(false, true)));
    await expect(access.forProject({ accountId: 'acc-1', projectKey: 'INC' })).resolves.toEqual({
      roles: [],
      source: 'none',
      jiraAdmin: true,
    });
  });

  it('treats a project the user cannot see as not found', async () => {
    const { access } = adapter(jsonResponse(404, {}));
    await expect(
      access.forProject({ accountId: 'acc-1', projectKey: 'INC' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('rejects a body that does not match what Jira documents', async () => {
    const { access } = adapter(
      jsonResponse(200, { permissions: { ADMINISTER_PROJECTS: { havePermission: 'yes' } } }),
    );
    await expect(
      access.forProject({ accountId: 'acc-1', projectKey: 'INC' }),
    ).rejects.toBeInstanceOf(UpstreamUnavailable);
  });
});
