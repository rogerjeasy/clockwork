import { route } from '@forge/api';
import { describe, expect, it, vi } from 'vitest';
import { STATE_PROPERTY, type JqlDocument } from '../../domain/obligations/jql';
import { NotFoundError, PermissionError } from '../../platform/errors';
import { instantRetries, jsonResponse } from '../../testing/http';
import type { ResponseLike } from '../http';
import property from './fixtures/issue-property-state.json';
import { createIssuePropertyAdapter } from './issuePropertyAdapter';
import type { JiraRequest } from './request';

const DOCUMENT: JqlDocument = {
  schemaVersion: 1,
  state: 'due_soon',
  nextDue: '2026-11-14T05:44:00Z',
  regimes: ['DORA', 'GDPR', 'NIS2'],
  open: 3,
};

function adapterReturning(...responses: ResponseLike[]) {
  const requestJira = vi.fn<JiraRequest>();
  for (const response of responses) requestJira.mockResolvedValueOnce(response);
  return {
    writer: createIssuePropertyAdapter({ requestJira, http: instantRetries() }),
    requestJira,
  };
}

describe('IssuePropertyAdapter.writeState (ADR-46)', () => {
  it('puts the document as the value Jira then returns for the property', async () => {
    // Jira answers 201 when it creates the property and 200 when it replaces it, with no body.
    const { writer, requestJira } = adapterReturning(jsonResponse(201, {}));
    await writer.writeState('10042', DOCUMENT);
    const [path, init] = requestJira.mock.calls[0] ?? [];
    expect(property.key).toBe(STATE_PROPERTY);
    expect(path?.value).toBe(
      route`/rest/api/3/issue/${'10042'}/properties/${STATE_PROPERTY}`.value,
    );
    expect(init?.method).toBe('PUT');
    expect(JSON.parse(init?.body ?? 'null')).toEqual(property.value);
  });

  it('replaces an existing property', async () => {
    const { writer } = adapterReturning(jsonResponse(200, {}));
    await expect(writer.writeState('10042', DOCUMENT)).resolves.toBeUndefined();
  });

  it('retries an outage, since writing the whole value again changes nothing', async () => {
    const { writer, requestJira } = adapterReturning(jsonResponse(503, {}), jsonResponse(200, {}));
    await writer.writeState('10042', DOCUMENT);
    expect(requestJira).toHaveBeenCalledTimes(2);
  });

  it('reports a refusal or a deleted issue as such', async () => {
    await expect(
      adapterReturning(jsonResponse(403, {})).writer.writeState('10042', DOCUMENT),
    ).rejects.toBeInstanceOf(PermissionError);
    await expect(
      adapterReturning(jsonResponse(404, {})).writer.writeState('10042', DOCUMENT),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});
