import type { ImpactCatalogue } from '@clockwork/shared/impact';
import { PermissionError, UpstreamUnavailable } from '../platform/errors';
import type { ImpactCataloguePort, StoredCatalogue } from '../ports/impactCatalogue';
import { createMemorySettingStore, type MemorySettingStore } from './fakes';
import type {
  Organization,
  OrganizationUsage,
  OrganizationsPort,
  ServiceDeskPort,
} from '../ports/organizations';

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
    /**
     * How Jira answers naming an organisation on an issue: `refused` as when the
     * field is not on the work type's screen (400), `missing` on a site without
     * the field, `unavailable` as an outage.
     */
    readonly issueField?: 'refused' | 'missing' | 'unavailable';
  } = {},
) {
  const orgs = new Map<string, string>();
  let created = 0;
  const onDesk = new Set<string>();
  const onIssue = new Map<string, string[]>();
  /** What else uses an organisation, by id; unlisted ones are used by nothing else. */
  const used = new Map<string, OrganizationUsage>();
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
    usage(orgId) {
      if (![...orgs.values()].includes(orgId)) return Promise.resolve('gone' as const);
      const requests = [...onIssue.entries()].filter(([, ids]) => ids.includes(orgId));
      const usage = used.get(orgId) ?? { members: false, otherDesks: false, requestIds: [] };
      return Promise.resolve({
        ...usage,
        requestIds: [...usage.requestIds, ...requests.map(([key]) => key)],
      });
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
      if (options.issueField === 'refused') {
        return Promise.reject(
          new UpstreamUnavailable(undefined, { retryable: false, status: 400 }),
        );
      }
      if (options.issueField === 'unavailable') return Promise.reject(new UpstreamUnavailable());
      if (options.issueField === 'missing') return Promise.resolve('no_field' as const);
      onIssue.set(issueKey, [...new Set([...(onIssue.get(issueKey) ?? []), ...orgIds])]);
      return Promise.resolve('set' as const);
    },
  };
  return { desk, orgs, onDesk, onIssue, used };
}
