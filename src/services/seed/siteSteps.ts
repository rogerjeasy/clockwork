import type { MappableRole, RoleMapping } from '@clockwork/shared';
import { canonicalJson } from '../../domain/evidence/chain';
import { UpstreamUnavailable, ValidationError } from '../../platform/errors';
import type { SettingStore, SettingVersion } from '../../ports/settings';
import type { StepOutcome } from '../../domain/seed/job';
import { isDemoCatalogue, linkOrganizations, type LinkOutcome } from '../impact/demoCatalogue';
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
  const version = await saveAsDemo(
    deps,
    deps.catalogue,
    'catalogue',
    deps.demo.catalogue,
    stored?.version ?? 0,
    job.requestedBy,
  );
  return { outcome: { status: 'done', note: null, count }, created: { catalogueVersion: version } };
};

function organizationsOutcome(outcome: LinkOutcome, made: number): StepOutcome {
  if (outcome === 'no_service_desk')
    return { status: 'attention', note: 'no_service_desk', count: 0 };
  if (outcome === 'not_permitted')
    return { status: 'attention', note: 'not_permitted', count: made };
  return made > 0
    ? { status: 'done', note: null, count: made }
    : { status: 'skipped', note: 'reused', count: 0 };
}

/**
 * The demo's customers as JSM organisations on the project's service desk.
 * The names it will create are saved before it creates any, and their ids
 * before it links them, so a stop at any point leaves nothing it made unlisted
 * (organisations that existed before are linked, never removed with the demo).
 */
const organizations: StepRun = async (deps, job, progress) => {
  const project = projectOf(job);
  const stored = await deps.catalogue.get();
  if (stored === null || !isDemoCatalogue(stored.catalogue, deps.demo.catalogue)) {
    throw new StepRefused('own_catalogue');
  }
  const names = stored.catalogue.customers.map((c) => c.name);
  let planned = job.created.plannedOrganizations;
  let made = job.created.organizationIds;
  const { catalogue: linked, outcome } = await linkOrganizations(
    deps.serviceDesk,
    project.key,
    stored.catalogue,
    {
      beforeCreate: async () => {
        if (planned !== null) return;
        const existing = new Set((await deps.organizations.all()).map((org) => org.name));
        planned = names.filter((name) => !existing.has(name));
        await progress.keep({ plannedOrganizations: planned });
      },
      afterCreate: async (ids) => {
        const mine = (planned ?? []).flatMap((name) => ids.get(name) ?? []);
        made = [...new Set([...made, ...mine])];
        await progress.keep({ organizationIds: made });
      },
    },
  );
  let created = {};
  if (canonicalJson(linked) !== canonicalJson(stored.catalogue)) {
    const version = await saveAsDemo(
      deps,
      deps.catalogue,
      'catalogue',
      linked,
      stored.version,
      job.requestedBy,
    );
    created = { catalogueVersion: version };
  }
  return { outcome: organizationsOutcome(outcome, made.length), created };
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
