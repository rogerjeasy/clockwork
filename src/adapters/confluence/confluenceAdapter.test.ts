import { route } from '@forge/api';
import { describe, expect, it, vi } from 'vitest';
import { PermissionError, UpstreamUnavailable } from '../../platform/errors';
import { instantRetries, jsonResponse } from '../../testing/http';
import type { ResponseLike } from '../http';
import { createConfluenceAdapter, type ConfluenceRequest } from './confluenceAdapter';
import { recordPageAdf } from './recordPage';
import attachmentUploaded from './fixtures/attachment-uploaded.json';
import pageCreated from './fixtures/page-created.json';
import pagesByTitle from './fixtures/pages-by-title.json';
import roleMode from './fixtures/space-role-mode.json';
import spaceCreated from './fixtures/space-created.json';
import spaceRoles from './fixtures/space-roles.json';
import spacesByKey from './fixtures/spaces-by-key.json';
import userCurrent from './fixtures/user-current.json';

const REACH = { status: 'available', mode: 'roles', appAccountId: '557058:clockwork-app' } as const;

function adapter(...responses: ResponseLike[]) {
  const requestConfluence = vi.fn<ConfluenceRequest>();
  for (const response of responses) requestConfluence.mockResolvedValueOnce(response);
  return {
    confluence: createConfluenceAdapter({
      requestConfluence,
      http: instantRetries(),
      boundary: () => 'cw-boundary',
    }),
    requestConfluence,
  };
}

const call = (mock: ReturnType<typeof vi.fn<ConfluenceRequest>>, index: number) => {
  const [path, init] = mock.mock.calls[index] ?? [];
  return { path: path?.value, init };
};
const bodyOf = (init: { body?: string | ArrayBuffer } | undefined) =>
  JSON.parse(typeof init?.body === 'string' ? init.body : 'null') as unknown;

describe('ConfluenceAdapter.reach', () => {
  it('reads the space access mode and the app’s own account', async () => {
    const { confluence, requestConfluence } = adapter(
      jsonResponse(200, roleMode),
      jsonResponse(200, userCurrent),
    );
    await expect(confluence.reach()).resolves.toEqual(REACH);
    expect(call(requestConfluence, 0).path).toBe(route`/wiki/api/v2/space-role-mode`.value);
    expect(call(requestConfluence, 1).path).toBe(route`/wiki/rest/api/user/current`.value);
  });

  it('reads a site still on legacy space permissions as such', async () => {
    const { confluence } = adapter(
      jsonResponse(200, { mode: 'PRE_ROLES' }),
      jsonResponse(200, userCurrent),
    );
    await expect(confluence.reach()).resolves.toMatchObject({ mode: 'legacy' });
  });

  it('says Confluence is unavailable when the app is not connected there, or the site has none', async () => {
    for (const status of [401, 403, 404]) {
      const { confluence } = adapter(jsonResponse(status, {}));
      await expect(confluence.reach()).resolves.toEqual({ status: 'unavailable' });
    }
  });

  it('logs which call Confluence refused, without its query or answer', async () => {
    const { confluence } = adapter(jsonResponse(404, { message: 'secret' }));
    const http = instantRetries();
    const logged = createConfluenceAdapter({
      requestConfluence: vi
        .fn<ConfluenceRequest>()
        .mockResolvedValue(jsonResponse(400, { message: 'no' })),
      http,
      boundary: () => 'b',
    });
    await expect(logged.findSpace('CWRR')).rejects.toBeInstanceOf(UpstreamUnavailable);
    expect(http.logger.warn).toHaveBeenCalledWith('confluence.refused', {
      component: 'confluence',
      operation: 'GET /wiki/api/v2/spaces',
      status: 400,
    });
    await expect(confluence.reach()).resolves.toEqual({ status: 'unavailable' });
  });

  it('treats an outage as an outage, not as Confluence missing', async () => {
    const { confluence } = adapter(
      jsonResponse(503, {}),
      jsonResponse(503, {}),
      jsonResponse(503, {}),
    );
    await expect(confluence.reach()).rejects.toBeInstanceOf(UpstreamUnavailable);
  });
});

describe('ConfluenceAdapter spaces (F7 C1, C2)', () => {
  it('finds the record space by its key', async () => {
    const { confluence, requestConfluence } = adapter(jsonResponse(200, spacesByKey));
    await expect(confluence.findSpace('CWRR')).resolves.toEqual({
      id: '98305',
      key: 'CWRR',
      url: 'https://northwind.atlassian.net/wiki/spaces/CWRR',
    });
    expect(call(requestConfluence, 0).path).toBe(route`/wiki/api/v2/spaces?keys=${'CWRR'}`.value);
    const none = adapter(jsonResponse(200, { results: [], _links: {} }));
    await expect(none.confluence.findSpace('CWRR')).resolves.toBeNull();
  });

  it('creates the space with exactly the app as admin and the reader groups as viewers', async () => {
    const { confluence, requestConfluence } = adapter(
      jsonResponse(200, spaceRoles),
      jsonResponse(200, spaceCreated),
    );
    const space = await confluence.createSpace(
      {
        key: 'CWRR',
        name: 'Regulatory Records',
        description: 'Kept by Clockwork.',
        readerGroupIds: ['g-compliance', 'g-auditors'],
      },
      REACH,
    );
    expect(space).toEqual({
      id: '98305',
      key: 'CWRR',
      url: 'https://northwind.atlassian.net/wiki/spaces/CWRR',
    });
    expect(call(requestConfluence, 0).path).toBe(route`/wiki/api/v2/space-roles`.value);
    const created = call(requestConfluence, 1);
    expect(created.path).toBe(route`/wiki/api/v2/spaces`.value);
    expect(created.init?.method).toBe('POST');
    expect(bodyOf(created.init)).toEqual({
      key: 'CWRR',
      name: 'Regulatory Records',
      description: { value: 'Kept by Clockwork.', representation: 'plain' },
      // Passing role assignments replaces the default access for every licensed user.
      roleAssignments: [
        {
          principal: { principalType: 'USER', principalId: '557058:clockwork-app' },
          roleId: 'role-admin',
        },
        {
          principal: { principalType: 'GROUP', principalId: 'g-compliance' },
          roleId: 'role-viewer',
        },
        { principal: { principalType: 'GROUP', principalId: 'g-auditors' }, roleId: 'role-viewer' },
      ],
    });
  });

  it('creates a private space where the site has no roles yet, since apps cannot set v1 permissions', async () => {
    const { confluence, requestConfluence } = adapter(jsonResponse(200, spaceCreated));
    await confluence.createSpace(
      {
        key: 'CWRR',
        name: 'Regulatory Records',
        description: 'Kept by Clockwork.',
        readerGroupIds: ['g'],
      },
      { ...REACH, mode: 'legacy' },
    );
    const created = call(requestConfluence, 0);
    expect(created.path).toBe(route`/wiki/rest/api/space/_private`.value);
    expect(bodyOf(created.init)).toEqual({
      key: 'CWRR',
      name: 'Regulatory Records',
      description: { plain: { value: 'Kept by Clockwork.', representation: 'plain' } },
    });
  });

  it('refuses to guess when the site names no admin or viewer role', async () => {
    const { confluence } = adapter(jsonResponse(200, { results: [], _links: {} }));
    await expect(
      confluence.createSpace(
        { key: 'CWRR', name: 'Regulatory Records', description: 'x', readerGroupIds: [] },
        REACH,
      ),
    ).rejects.toBeInstanceOf(UpstreamUnavailable);
  });

  it('gives groups the viewer role and takes it from others, naming only those', async () => {
    const { confluence, requestConfluence } = adapter(
      jsonResponse(200, spaceRoles),
      jsonResponse(200, {}),
    );
    await confluence.updateReaders(
      { id: '98305', key: 'CWRR', url: null },
      { add: ['g-auditors'], remove: ['g-old-auditors'] },
    );
    const changed = call(requestConfluence, 1);
    expect(changed.path).toBe(route`/wiki/api/v2/spaces/${'98305'}/role-assignments`.value);
    expect(changed.init?.method).toBe('POST');
    expect(bodyOf(changed.init)).toEqual([
      { principal: { principalType: 'GROUP', principalId: 'g-auditors' }, roleId: 'role-viewer' },
      // Without a role id, the principal loses its role in the space.
      { principal: { principalType: 'GROUP', principalId: 'g-old-auditors' } },
    ]);
  });

  it('writes nothing when no group changes', async () => {
    const { confluence, requestConfluence } = adapter();
    await confluence.updateReaders(
      { id: '98305', key: 'CWRR', url: null },
      { add: [], remove: [] },
    );
    expect(requestConfluence).not.toHaveBeenCalled();
  });
});

describe('ConfluenceAdapter pages (F7 C3)', () => {
  it('finds the incident’s page by its title in the space', async () => {
    const { confluence, requestConfluence } = adapter(jsonResponse(200, pagesByTitle));
    await expect(confluence.findPage('98305', 'INC-412 · Regulatory Record')).resolves.toEqual({
      id: '131073',
      version: 3,
      url: 'https://northwind.atlassian.net/wiki/spaces/CWRR/pages/131073/INC-412+Regulatory+Record',
    });
    expect(call(requestConfluence, 0).path).toBe(
      route`/wiki/api/v2/spaces/${'98305'}/pages?title=${'INC-412 · Regulatory Record'}&status=current`
        .value,
    );
    const none = adapter(jsonResponse(200, { results: [], _links: {} }));
    await expect(none.confluence.findPage('98305', 'x')).resolves.toBeNull();
  });

  it('creates a page in ADF, and updates it as the next version', async () => {
    const report = {
      title: 'Evidence record · INC-412',
      issueKey: 'INC-412',
      generatedAt: '2026-11-14T06:00:00.000Z',
      meta: [],
      obligations: [],
      decisions: [],
      timeline: [],
      footer: 'Nothing recorded yet.',
      banner: null,
    };
    const adf = recordPageAdf(report);
    const { confluence, requestConfluence } = adapter(
      jsonResponse(200, pageCreated),
      jsonResponse(200, { ...pageCreated, version: { number: 2 } }),
    );
    const page = await confluence.createPage('98305', 'INC-412 · Regulatory Record', report);
    expect(page.version).toBe(1);
    const created = call(requestConfluence, 0);
    expect(created.path).toBe(route`/wiki/api/v2/pages`.value);
    expect(bodyOf(created.init)).toEqual({
      spaceId: '98305',
      status: 'current',
      title: 'INC-412 · Regulatory Record',
      body: { representation: 'atlas_doc_format', value: JSON.stringify(adf) },
    });
    const updated = await confluence.updatePage(
      page,
      'INC-412 · Regulatory Record',
      report,
      'Event 7',
    );
    expect(updated.version).toBe(2);
    const put = call(requestConfluence, 1);
    expect(put.path).toBe(route`/wiki/api/v2/pages/${'131073'}`.value);
    expect(put.init?.method).toBe('PUT');
    expect(bodyOf(put.init)).toMatchObject({
      id: '131073',
      status: 'current',
      version: { number: 2, message: 'Event 7' },
    });
  });
});

describe('ConfluenceAdapter.removePage (F7 C10)', () => {
  it('moves the page to the trash, and takes a page already gone as done', async () => {
    const { confluence, requestConfluence } = adapter(jsonResponse(204, {}), jsonResponse(404, {}));
    await confluence.removePage('131073');
    expect(call(requestConfluence, 0)).toMatchObject({
      path: route`/wiki/api/v2/pages/${'131073'}`.value,
      init: { method: 'DELETE' },
    });
    await expect(confluence.removePage('131073')).resolves.toBeUndefined();
  });

  it('says when Confluence refuses', async () => {
    const { confluence } = adapter(jsonResponse(403, {}));
    await expect(confluence.removePage('131073')).rejects.toBeInstanceOf(PermissionError);
  });
});

describe('ConfluenceAdapter.attach (F7 C4)', () => {
  it('uploads the file as multipart form data, built by hand, as a new version when it exists', async () => {
    const { confluence, requestConfluence } = adapter(jsonResponse(200, attachmentUploaded));
    await confluence.attach('131073', {
      filename: 'INC-412-evidence-pack.zip',
      mediaType: 'application/zip',
      bytes: Uint8Array.from([0x50, 0x4b, 0x03, 0x04]),
    });
    const { path, init } = call(requestConfluence, 0);
    expect(path).toBe(
      route`/wiki/rest/api/content/${'131073'}/child/attachment?status=current`.value,
    );
    expect(init?.method).toBe('PUT');
    expect(init?.headers).toMatchObject({
      'Content-Type': 'multipart/form-data; boundary=cw-boundary',
      'X-Atlassian-Token': 'nocheck',
    });
    const body = Buffer.from(init?.body as ArrayBuffer);
    const text = body.toString('latin1');
    expect(text).toContain(
      '--cw-boundary\r\nContent-Disposition: form-data; name="file"; filename="INC-412-evidence-pack.zip"\r\nContent-Type: application/zip\r\n\r\nPK\u0003\u0004\r\n',
    );
    expect(text).not.toContain('name="comment"');
    expect(text).toContain('name="minorEdit"\r\n\r\ntrue\r\n');
    expect(text.endsWith('--cw-boundary--\r\n')).toBe(true);
  });

  it('never retries an upload Confluence may have taken', async () => {
    const { confluence, requestConfluence } = adapter(jsonResponse(500, {}));
    await expect(
      confluence.attach('1', {
        filename: 'a.zip',
        mediaType: 'application/zip',
        bytes: new Uint8Array(),
      }),
    ).rejects.toBeInstanceOf(UpstreamUnavailable);
    expect(requestConfluence).toHaveBeenCalledTimes(1);
  });
});
