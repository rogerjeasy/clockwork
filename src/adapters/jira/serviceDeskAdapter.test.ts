import type { Route } from '@forge/api';
import { describe, expect, it, vi } from 'vitest';
import { PermissionError } from '../../platform/errors';
import { instantRetries, jsonResponse } from '../../testing/http';
import type { ResponseLike } from '../http';
import fields from './fixtures/fields.json';
import named from './fixtures/issue-organizations.json';
import organizations from './fixtures/servicedesk-organizations.json';
import desks from './fixtures/servicedesks.json';
import { createOrganizationsAdapter } from './organizationsAdapter';

const noContent: ResponseLike = { ...jsonResponse(204, null), ok: true };

function adapterReturning(...responses: ResponseLike[]) {
  const requestJira =
    vi.fn<(r: Route, init?: { method: string; body?: string }) => Promise<ResponseLike>>();
  for (const r of responses) requestJira.mockResolvedValueOnce(r);
  const adapter = createOrganizationsAdapter({
    requestJira,
    http: instantRetries(),
    now: () => 0,
    fieldTtlMs: 60_000,
  });
  const calls = () =>
    requestJira.mock.calls.map(([path, init]) => [
      init?.method ?? 'GET',
      path.value,
      ...(init?.body ? [JSON.parse(init.body) as unknown] : []),
    ]);
  return { adapter, calls };
}

describe('ServiceDesk: ensureOrganizations', () => {
  it('finds existing organisations by name and creates only the missing ones', async () => {
    const { adapter, calls } = adapterReturning(
      jsonResponse(200, organizations),
      jsonResponse(201, { id: '5', name: 'Bravo SARL' }),
    );
    const ids = await adapter.ensureOrganizations(['Acme Ltd', 'Bravo SARL']);
    expect([...ids]).toEqual([
      ['Acme Ltd', '4'],
      ['Bravo SARL', '5'],
    ]);
    expect(calls()).toEqual([
      ['GET', '/rest/servicedeskapi/organization?start=0&limit=50'],
      ['POST', '/rest/servicedeskapi/organization', { name: 'Bravo SARL' }],
    ]);
  });

  it('reads every page of organisations before deciding one is missing', async () => {
    const first = { ...organizations, isLastPage: false, values: [] };
    const { adapter, calls } = adapterReturning(
      jsonResponse(200, first),
      jsonResponse(200, organizations),
    );
    await adapter.ensureOrganizations(['Acme Ltd']);
    expect(calls().map((call) => call[1])).toEqual([
      '/rest/servicedeskapi/organization?start=0&limit=50',
      '/rest/servicedeskapi/organization?start=50&limit=50',
    ]);
  });

  it('passes on a refusal, so the seed can say the caller is not an agent', async () => {
    const { adapter } = adapterReturning(jsonResponse(403, {}));
    await expect(adapter.ensureOrganizations(['Acme Ltd'])).rejects.toBeInstanceOf(PermissionError);
  });
});

describe('ServiceDesk: serviceDeskOf', () => {
  it('finds the service desk of a project', async () => {
    const { adapter, calls } = adapterReturning(jsonResponse(200, desks));
    await expect(adapter.serviceDeskOf('INC')).resolves.toBe('1');
    expect(calls()).toEqual([['GET', '/rest/servicedeskapi/servicedesk?start=0&limit=50']]);
  });

  it('answers null for a project without one', async () => {
    const { adapter } = adapterReturning(jsonResponse(200, { ...desks, values: [] }));
    await expect(adapter.serviceDeskOf('OPS')).resolves.toBeNull();
  });
});

describe('ServiceDesk: addToServiceDesk', () => {
  it('adds each organisation to the service desk', async () => {
    const { adapter, calls } = adapterReturning(noContent, noContent);
    await adapter.addToServiceDesk('1', ['4', '5']);
    expect(calls()).toEqual([
      ['POST', '/rest/servicedeskapi/servicedesk/1/organization', { organizationId: 4 }],
      ['POST', '/rest/servicedeskapi/servicedesk/1/organization', { organizationId: 5 }],
    ]);
  });
});

describe('ServiceDesk: addToIssue', () => {
  it('sets the Organizations field to those already there plus the new ones', async () => {
    const { adapter, calls } = adapterReturning(
      jsonResponse(200, fields),
      jsonResponse(200, named),
      noContent,
    );
    await expect(adapter.addToIssue('INC-1', ['4', '7'])).resolves.toBe('set');
    expect(calls().at(-1)).toEqual([
      'PUT',
      '/rest/api/3/issue/INC-1',
      { fields: { customfield_10002: [4, 7] } },
    ]);
  });

  it('does nothing on a site without the Organizations field, and says so', async () => {
    const { adapter, calls } = adapterReturning(jsonResponse(200, [fields[0]]));
    await expect(adapter.addToIssue('INC-1', ['4'])).resolves.toBe('no_field');
    expect(calls()).toHaveLength(1);
  });
});
