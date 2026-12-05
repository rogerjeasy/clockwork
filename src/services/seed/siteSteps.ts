import type { MappableRole, RoleMapping } from '@clockwork/shared';
import type { ImpactCatalogue } from '@clockwork/shared/impact';
import { canonicalJson } from '../../domain/evidence/chain';
import { PermissionError, UpstreamUnavailable, ValidationError } from '../../platform/errors';
import type { SettingStore, SettingVersion } from '../../ports/settings';
import { ensureDemoProfile } from '../profile/demoProfile';
import { projectOf, StepRefused, type SeedDeps, type StepRun } from './deps';

// The site-wide part of the demo (F12): the entity profile, the catalogue
// with its customers as JSM organisations, and roles for a one-person site.

const BUSY = 'Someone else is changing this site’s settings. Try again.';

// A one-person site has nobody else to map: the roles without a stand-in go to
// the project's administrators, so the admin can approve contract notices and
// read the evidence. Compliance, Legal and DPO already fall to project admins.
const DEMO_ROLES: readonly MappableRole[] = ['account', 'executive', 'auditor'];
const ADMIN_ROLE = 'Administrators';

const sameIds = (a: readonly { id: string }[], b: readonly { id: string }[]) =>
  a.map((x) => x.id).join() === b.map((x) => x.id).join();

/** Whether the stored catalogue is the demo's (or empty), so the demo may change it. */
export function isDemoCatalogue(stored: ImpactCatalogue | null, demo: ImpactCatalogue): boolean {
  if (stored === null) return true;
  if (stored.services.length === 0 && stored.customers.length === 0) return true;
  return sameIds(stored.services, demo.services) && sameIds(stored.customers, demo.customers);
}

/** Saves one version of a setting as the demo, once per version however often it is retried. */
export async function saveAsDemo<T>(
  deps: Pick<SeedDeps, 'sha256' | 'now'>,
  store: SettingStore<T>,
  name: string,
  doc: T,
  expectedVersion: number,
  by: string,
): Promise<number> {
  const outcome = await store.save({
    doc,
    expectedVersion,
    by,
    at: deps.now(),
    reason: null,
    idempotencyKey: `demo-${name}-${String(expectedVersion + 1)}`,
    requestHash: deps.sha256(canonicalJson({ doc, expectedVersion })),
  });
  if (outcome.kind === 'saved' || outcome.kind === 'repeat') return outcome.version;
  throw new UpstreamUnavailable(BUSY);
}

const profile: StepRun = async (deps, job) => {
  const result = await ensureDemoProfile(deps.profiles, deps.demo.profile, {
    by: job.requestedBy,
    at: deps.now(),
    sha256: deps.sha256,
  }).catch((error: unknown) => {
    if (error instanceof ValidationError) throw new StepRefused('own_profile');
    throw error;
  });
  const status = result === 'unchanged' ? 'skipped' : 'done';
  return { outcome: { status, note: result === 'unchanged' ? 'reused' : null, count: null } };
};

const catalogue: StepRun = async (deps, job) => {
  const stored = await deps.catalogue.get();
  if (!isDemoCatalogue(stored?.catalogue ?? null, deps.demo.catalogue)) {
    throw new StepRefused('own_catalogue');
  }
  const count = deps.demo.catalogue.services.length;
  if (stored !== null && stored.catalogue.services.length > 0) {
    return { outcome: { status: 'skipped', note: 'reused', count } };
  }
  const version = stored?.version ?? 0;
  await saveAsDemo(
    deps,
    deps.catalogue,
    'catalogue',
    deps.demo.catalogue,
    version,
    job.requestedBy,
  );
  return { outcome: { status: 'done', note: null, count } };
};

// Jira refused the app: the step says so and the demo goes on.
const REFUSED = Symbol('refused');

async function permitted<T>(work: Promise<T>): Promise<T | typeof REFUSED> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof PermissionError) return REFUSED;
    throw error;
  }
}

const organizations: StepRun = async (deps, job) => {
  const project = projectOf(job);
  const desk = await permitted(deps.serviceDesk.serviceDeskOf(project.key));
  if (desk === REFUSED)
    return { outcome: { status: 'attention', note: 'not_permitted', count: 0 } };
  if (desk === null) return { outcome: { status: 'attention', note: 'no_service_desk', count: 0 } };
  const stored = await deps.catalogue.get();
  if (stored === null || !isDemoCatalogue(stored.catalogue, deps.demo.catalogue)) {
    throw new StepRefused('own_catalogue');
  }
  // Organisations that existed before the demo are linked but never removed with it.
  const before = new Set((await deps.organizations.all()).map((org) => org.id));
  const names = stored.catalogue.customers.map((c) => c.name);
  const ids = await permitted(deps.serviceDesk.ensureOrganizations(names));
  if (ids === REFUSED) return { outcome: { status: 'attention', note: 'not_permitted', count: 0 } };
  const customers = stored.catalogue.customers.map((c) => ({
    ...c,
    orgId: ids.get(c.name) ?? c.orgId,
  }));
  const orgIds = customers.flatMap((c) => (c.orgId === null ? [] : [c.orgId]));
  const made = orgIds.filter((orgId) => !before.has(orgId));
  const added = await permitted(deps.serviceDesk.addToServiceDesk(desk, orgIds));
  const linked = { ...stored.catalogue, customers };
  if (canonicalJson(linked) !== canonicalJson(stored.catalogue)) {
    await saveAsDemo(deps, deps.catalogue, 'catalogue', linked, stored.version, job.requestedBy);
  }
  const created = { organizationIds: [...new Set([...job.created.organizationIds, ...made])] };
  const outcome =
    added === REFUSED
      ? ({ status: 'attention', note: 'not_permitted', count: made.length } as const)
      : ({
          status: made.length > 0 ? 'done' : 'skipped',
          note: made.length > 0 ? null : 'reused',
          count: made.length,
        } as const);
  return { outcome, created };
};

/** The demo roles nobody holds through a mapping. */
export function unmappedDemoRoles(current: SettingVersion<RoleMapping> | null): MappableRole[] {
  return DEMO_ROLES.filter((role) => (current?.doc.roles[role] ?? []).length === 0);
}

/** The mapping with these roles given to the project role, the others as they were. */
export function demoMapping(
  current: SettingVersion<RoleMapping> | null,
  unmapped: readonly MappableRole[],
  principal: { readonly roleId: number; readonly name: string },
): RoleMapping {
  const roles = { ...(current?.doc.roles ?? {}) };
  for (const role of unmapped) roles[role] = [{ kind: 'project_role', ...principal }];
  return { schemaVersion: 1, roles };
}

const roles: StepRun = async (deps, job) => {
  const current = await deps.roleMapping.current();
  const unmapped = unmappedDemoRoles(current);
  if (unmapped.length === 0) {
    return { outcome: { status: 'skipped', note: 'already_mapped', count: 0 } };
  }
  const admin = (await deps.directory.projectRoles()).find((role) => role.name === ADMIN_ROLE);
  if (!admin) return { outcome: { status: 'attention', note: 'no_admin_role', count: 0 } };
  const mapping = demoMapping(current, unmapped, { roleId: admin.roleId, name: admin.name });
  const version = await saveAsDemo(
    deps,
    deps.roleMapping,
    'roles',
    mapping,
    current?.version ?? 0,
    job.requestedBy,
  );
  return {
    outcome: { status: 'done', note: null, count: unmapped.length },
    created: { rolesVersion: version },
  };
};

export const SITE_STEPS = { profile, catalogue, organizations, roles } as const;
