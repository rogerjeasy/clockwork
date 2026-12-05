import type { RoleMapping } from '@clockwork/shared';
import { EMPTY_CATALOGUE } from '@clockwork/shared/impact';
import { unnotedIntents, type DemoIncidentRef, type SeedJob } from '../../domain/seed/job';
import { AppError, PermissionError } from '../../platform/errors';
import type { StepOutcome } from '../../domain/seed/job';
import type { SeedDeps, StepRun } from './deps';
import { saveAsDemo } from './siteSteps';

// Removing the demo (F12, ADR-38) takes away only what the demo made and
// nobody has taken over since. It deletes an incident only if the job noted
// it (or, for one Jira created but the job never noted, the app created it
// with a saved intent's stamp), the stamp is still there, it has no
// sub-tasks, and nobody but an app has changed it in Jira or recorded
// anything on it in Clockwork. An organisation someone uses, a catalogue or
// role mapping someone changed, and every organisation that existed before
// stay. The entity profile stays too: it is a hash-chained history that
// incidents' evidence may point to.

const EMPTY_ROLES: RoleMapping = { schemaVersion: 1, roles: {} };

function ended(left: number, note: StepOutcome['note'], count: number): StepOutcome {
  if (left > 0) return { status: 'attention', note, count };
  return { status: count > 0 ? 'done' : 'skipped', note: null, count };
}

type IssueRemoval = 'deleted' | 'gone' | 'left' | 'not_permitted';

/** Deletes one demo incident, unless it no longer carries its stamp or people have worked on it. */
async function removeIssue(
  deps: SeedDeps,
  issueId: string,
  nonce: string,
  app: string,
): Promise<IssueRemoval> {
  const state = await deps.demoIssues.inspect(issueId);
  if (state === 'gone' || state === 'not_permitted') return state;
  if (state.stamp?.nonce !== nonce || state.subtasks > 0 || state.changedByPeople) return 'left';
  // A decision, approval or submission someone recorded lives in the evidence, not in Jira's history.
  const chain = await deps.incidents.chain(issueId);
  if (chain.some((event) => event.actor !== app)) return 'left';
  const deleted = await deps.demoIssues.delete(issueId);
  // Jira refuses while it has sub-tasks, which someone added since it was read.
  return deleted === 'refused' ? 'left' : deleted;
}

/** Issues Jira created for an intent the job never noted: found by the app's own stamp. */
async function sweep(deps: SeedDeps, job: SeedJob, app: string) {
  const results: IssueRemoval[] = [];
  const intents = unnotedIntents(job);
  if (intents.length === 0 || job.project === null) return results;
  for (const intent of intents) {
    for (const issue of await deps.demoIssues.findStamped(job.project.key, intent.nonce)) {
      results.push(await removeIssue(deps, issue.id, intent.nonce, app));
    }
  }
  return results;
}

const issues: StepRun = async (deps, job) => {
  const app = await deps.demoIssues.appAccountId();
  const kept: DemoIncidentRef[] = [];
  const results: IssueRemoval[] = [];
  for (const issue of job.created.incidents) {
    if (!issue.present) {
      kept.push(issue);
      continue;
    }
    const result = await removeIssue(deps, issue.id, issue.nonce, app);
    results.push(result);
    kept.push({ ...issue, present: result === 'left' || result === 'not_permitted' });
  }
  results.push(...(await sweep(deps, job, app)));
  const removed = results.filter((r) => r === 'deleted').length;
  const left = results.filter((r) => r === 'left' || r === 'not_permitted').length;
  const note = results.includes('not_permitted') ? 'not_permitted' : 'left_in_jira';
  return { outcome: ended(left, note, removed), created: { incidents: kept } };
};

const records: StepRun = async (deps, job) => {
  let removed = 0;
  try {
    for (const issue of job.created.incidents.filter((i) => !i.present)) {
      const page = await deps.recordState.incident(issue.id);
      if (!page) continue;
      // Moves the page to the space's trash, where a space admin can still restore it.
      await deps.confluence.removePage(page.pageId);
      await deps.recordState.clearIncident(issue.id);
      removed += 1;
    }
  } catch (error) {
    if (error instanceof AppError && error.retryable) throw error;
    return { outcome: { status: 'attention', note: 'not_connected', count: removed } };
  }
  return { outcome: ended(0, null, removed) };
};

type OrganizationRemoval = 'deleted' | 'gone' | 'in_use' | 'not_permitted';

/** Deletes one organisation the demo created, unless customers, another desk or other requests use it. */
async function removeOrganization(
  deps: SeedDeps,
  orgId: string,
  deskId: string | null,
  ours: ReadonlySet<string>,
): Promise<OrganizationRemoval> {
  try {
    const usage = await deps.serviceDesk.usage(orgId, deskId ?? '');
    if (usage === 'gone') return 'gone';
    const others = usage.requestIds.filter((id) => !ours.has(id));
    if (usage.members || usage.otherDesks || others.length > 0) return 'in_use';
    return await deps.serviceDesk.deleteOrganization(orgId);
  } catch (error) {
    if (error instanceof PermissionError) return 'not_permitted';
    throw error;
  }
}

const organizations: StepRun = async (deps, job) => {
  if (job.created.organizationIds.length === 0) {
    return { outcome: ended(0, null, 0) };
  }
  const deskId = job.project
    ? await deps.serviceDesk.serviceDeskOf(job.project.key).catch((error: unknown) => {
        if (error instanceof PermissionError) return null;
        throw error;
      })
    : null;
  // The demo's own incidents name its organisations; those requests do not keep one alive.
  const ours = new Set(job.created.incidents.flatMap((i) => [i.id, i.key]));
  const left: string[] = [];
  let removed = 0;
  let refused = false;
  for (const orgId of job.created.organizationIds) {
    const result = await removeOrganization(deps, orgId, deskId, ours);
    if (result === 'deleted') removed += 1;
    if (result === 'in_use' || result === 'not_permitted') left.push(orgId);
    if (result === 'not_permitted') refused = true;
  }
  return {
    outcome: ended(left.length, refused ? 'not_permitted' : 'in_use', removed),
    created: { organizationIds: left },
  };
};

const catalogue: StepRun = async (deps, job) => {
  const stored = await deps.catalogue.get();
  const saved = job.created.catalogueVersion;
  if (
    stored === null ||
    saved === null ||
    stored.catalogue.services.length + stored.catalogue.customers.length === 0
  ) {
    return { outcome: { status: 'skipped', note: null, count: 0 } };
  }
  if (stored.version !== saved) {
    // Someone saved the catalogue since the demo did: it is theirs now.
    return {
      outcome: { status: 'attention', note: 'edited', count: 0 },
      created: { catalogueVersion: null },
    };
  }
  await saveAsDemo(
    deps,
    deps.catalogue,
    'catalogue',
    EMPTY_CATALOGUE,
    stored.version,
    job.requestedBy,
  );
  return {
    outcome: { status: 'done', note: null, count: stored.catalogue.services.length },
    created: { catalogueVersion: null },
  };
};

const roles: StepRun = async (deps, job) => {
  const saved = job.created.rolesVersion;
  if (saved === null) return { outcome: { status: 'skipped', note: null, count: 0 } };
  const current = await deps.roleMapping.current();
  if (current?.version !== saved) {
    // Someone changed the mapping since: it is theirs now.
    return {
      outcome: { status: 'attention', note: 'edited', count: 0 },
      created: { rolesVersion: null },
    };
  }
  const [, before] = await deps.roleMapping.history(2);
  const doc = before?.doc ?? EMPTY_ROLES;
  await saveAsDemo(deps, deps.roleMapping, 'roles', doc, current.version, job.requestedBy);
  return { outcome: { status: 'done', note: null, count: 1 }, created: { rolesVersion: null } };
};

export const REMOVE_STEP_RUNS = { issues, records, organizations, catalogue, roles } as const;
