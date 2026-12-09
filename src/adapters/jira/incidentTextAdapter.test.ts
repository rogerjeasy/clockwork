import { route, type Route } from '@forge/api';
import { describe, expect, it, vi } from 'vitest';
import { NotFoundError, UpstreamUnavailable } from '../../platform/errors';
import { instantRetries, jsonResponse } from '../../testing/http';
import type { ResponseLike } from '../http';
import comment from './fixtures/comment.json';
import restricted from './fixtures/comment-restricted.json';
import described from './fixtures/issue-description.json';
import { createIncidentTextAdapter } from './incidentTextAdapter';

function adapterReturning(...responses: ResponseLike[]) {
  const requestJira = vi.fn<(r: Route) => Promise<ResponseLike>>();
  for (const r of responses) requestJira.mockResolvedValueOnce(r);
  return {
    adapter: createIncidentTextAdapter({ requestJira, http: instantRetries() }),
    requestJira,
  };
}

describe('IncidentTextAdapter (ADR-49)', () => {
  it('reads the description as plain text, one line per paragraph', async () => {
    const { adapter, requestJira } = adapterReturning(jsonResponse(200, described));
    await expect(adapter.description('INC-412')).resolves.toBe(
      'Card authorisations are failing for merchants across the EU.\nResponder update: 18% of our clients cannot take card payments.\n',
    );
    expect(requestJira.mock.calls[0]?.[0].value).toBe(
      route`/rest/api/3/issue/${'INC-412'}?fields=description`.value,
    );
  });

  it('reads an incident without a description as empty', async () => {
    const { adapter } = adapterReturning(jsonResponse(200, { fields: { description: null } }));
    await expect(adapter.description('INC-412')).resolves.toBe('');
  });

  it('reads one comment, and none the user cannot see or that does not exist', async () => {
    const { adapter, requestJira } = adapterReturning(
      jsonResponse(200, comment),
      jsonResponse(404, { errorMessages: ['Can not find a comment for the id: 99.'] }),
      jsonResponse(400, { errorMessages: ['Invalid comment id'] }),
    );
    await expect(adapter.comment('INC-412', '10021')).resolves.toEqual({
      text: 'The card schemes estimate 3 hours before authorisations recover.\n',
      // A JSM internal note (jsdPublic false) is for agents, who are the panel's viewers.
      restricted: false,
    });
    expect(requestJira.mock.calls[0]?.[0].value).toBe(
      route`/rest/api/3/issue/${'INC-412'}/comment/${'10021'}`.value,
    );
    await expect(adapter.comment('INC-412', '99')).resolves.toBeNull();
    await expect(adapter.comment('INC-412', '10022')).resolves.toBeNull();
  });

  it('marks a comment Jira shows only to a role or group as restricted', async () => {
    const { adapter } = adapterReturning(jsonResponse(200, restricted));
    await expect(adapter.comment('INC-412', '10030')).resolves.toEqual({
      text: 'Legal only: 40% of clients affected, do not share yet.\n',
      restricted: true,
    });
  });

  it('never asks Jira for a comment id that is not one', async () => {
    const { adapter, requestJira } = adapterReturning();
    await expect(adapter.comment('INC-412', '../../myself')).resolves.toBeNull();
    expect(requestJira).not.toHaveBeenCalled();
  });

  it('reports an incident it cannot read, and an unreadable answer', async () => {
    const missing = adapterReturning(jsonResponse(404, {}));
    await expect(missing.adapter.description('INC-9')).rejects.toBeInstanceOf(NotFoundError);
    const odd = adapterReturning(jsonResponse(200, { fields: { description: 'plain' } }));
    await expect(odd.adapter.description('INC-9')).rejects.toBeInstanceOf(UpstreamUnavailable);
    const oddComment = adapterReturning(jsonResponse(200, { id: '1', body: 7 }));
    await expect(oddComment.adapter.comment('INC-9', '1')).rejects.toBeInstanceOf(
      UpstreamUnavailable,
    );
  });
});
