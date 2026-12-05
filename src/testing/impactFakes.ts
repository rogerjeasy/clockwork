import type { ImpactCatalogue } from '@clockwork/shared/impact';
import { PermissionError } from '../platform/errors';
import type { ImpactCataloguePort, StoredCatalogue } from '../ports/impactCatalogue';
import { createMemorySettingStore, type MemorySettingStore } from './fakes';
import type { Organization, OrganizationsPort, ServiceDeskPort } from '../ports/organizations';

// In-memory ports for the impact service's tests, behaving like the adapters.

export function createMemoryCatalogueStore(
  initial: ImpactCatalogue | null = null,
): ImpactCataloguePort &
  MemorySettingStore<ImpactCatalogue> & { readonly stored: () => StoredCatalogue | null } {
  const log = createMemorySettingStore(initial);
  const stored = () => {
    const latest = log.latest();
    return latest && { catalogue: latest.doc, version: latest.version };
  };
  return { ...log, stored, get: () => Promise.resolve(stored()) };
}

export function fakeOrganizations(
  onIssue: readonly Organization[] | 'unavailable' = [],
): OrganizationsPort {
  return {
    onIssue: () =>
      onIssue === 'unavailable' ? Promise.reject(new PermissionError()) : Promise.resolve(onIssue),
    all: () => Promise.resolve(onIssue === 'unavailable' ? [] : onIssue),
  };
}

/** A service desk that hands out ids 1, 2, 3, … and records what was linked where. */
export function createFakeServiceDesk(
  options: {
    /** Which step Jira refuses for the caller. */
    readonly forbidden?: 'desk' | 'create' | 'addToDesk' | 'delete';
    readonly noDesk?: boolean;
    readonly issueFieldFails?: boolean;
  } = {},
) {
  const orgs = new Map<string, string>();
  let created = 0;
  const onDesk = new Set<string>();
  const onIssue = new Map<string, string[]>();
  const desk: ServiceDeskPort = {
    serviceDeskOf: () =>
      options.forbidden === 'desk'
        ? Promise.reject(new PermissionError())
        : Promise.resolve(options.noDesk ? null : '1'),
    ensureOrganizations(names) {
      if (options.forbidden === 'create') return Promise.reject(new PermissionError());
      for (const name of names) if (!orgs.has(name)) orgs.set(name, String((created += 1)));
      return Promise.resolve(new Map(names.map((name) => [name, orgs.get(name) ?? ''])));
    },
    addToServiceDesk(_deskId, orgIds) {
      if (options.forbidden === 'addToDesk') return Promise.reject(new PermissionError());
      for (const id of orgIds) onDesk.add(id);
      return Promise.resolve();
    },
    deleteOrganization(orgId) {
      if (options.forbidden === 'delete') return Promise.reject(new PermissionError());
      const name = [...orgs.entries()].find(([, id]) => id === orgId)?.[0];
      if (name === undefined) return Promise.resolve('gone' as const);
      orgs.delete(name);
      onDesk.delete(orgId);
      return Promise.resolve('deleted' as const);
    },
    addToIssue(issueKey, orgIds) {
      if (options.issueFieldFails) return Promise.reject(new Error('field not on screen'));
      onIssue.set(issueKey, [...new Set([...(onIssue.get(issueKey) ?? []), ...orgIds])]);
      return Promise.resolve();
    },
  };
  return { desk, orgs, onDesk, onIssue };
}
