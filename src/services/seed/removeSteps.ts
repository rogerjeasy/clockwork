import { DEMO_LABEL, type RoleMapping } from '@clockwork/shared';
import { EMPTY_CATALOGUE } from '@clockwork/shared/impact';
import type { DemoIncidentRef, SeedJob } from '../../domain/seed/job';
import { AppError, PermissionError } from '../../platform/errors';
import type { StepOutcome } from '../../domain/seed/job';
import { demoProof, type SeedDeps, type StepRun } from './deps';
import { isDemoCatalogue, saveAsDemo } from './siteSteps';

// Removing the demo (F12, ADR-38) takes away only what the demo made and
// nobody has taken over since. It deletes only incidents the job noted, that
// still carry the label and the app's proof, that no person has edited or
// commented on and that have no sub-tasks. A catalogue or role mapping someone
// edited, and every organisation that existed before, stay too. The entity profile stays too: it is a hash-chained
// history that incidents' evidence may point to.

const EMPTY_ROLES: RoleMapping = { schemaVersion: 1, roles: {} };

function ended(left: number, note: StepOutcome['note'], count: number): StepOutcome {
  if (left > 0) return { status: 'attention', note, count };
  return { status: count > 0 ? 'done' : 'skipped', note: null, count };
}

type IssueRemoval = 'deleted' | 'gone' | 'left' | 'not_permitted';

/** Deletes one noted incident, unless it is no longer provably the demo's or people have worked on it. */
async function removeIssue(
  deps: SeedDeps,
  job: SeedJob,
  issue: DemoIncidentRef,
): Promise<IssueRemoval> {
  const state = await deps.demoIssues.inspect(issue.id);
  if (state === 'gone' || state === 'not_permitted') return state;
  const proven =
    state.labels.includes(DEMO_LABEL) && state.mark === demoProof(deps, job, issue.role, issue.id);
  if (!proven || state.subtasks > 0 || state.changedByPeople) return 'left';
  const deleted = await deps.demoIssues.delete(issue.id);
  // Jira refuses while it has sub-tasks, which someone added since it was read.
  return deleted === 'refused' ? 'left' : deleted;
}

const issues: StepRun = async (deps, job) => {
  const kept: DemoIncidentRef[] = [];
  let removed = 0;
  let refused = false;
  for (const issue of job.created.incidents) {
    if (!issue.present) {
      kept.push(issue);
      continue;
    }
    const result = await removeIssue(deps, job, issue);
    if (result === 'deleted') removed += 1;
    if (result === 'not_permitted') refused = true;
    kept.push({ ...issue, present: result === 'left' || result === 'not_permitted' });
  }
  const left = kept.filter((i) => i.present).length;
  const outcome = ended(left, refused ? 'not_permitted' : 'left_in_jira', removed);
  return { outcome, created: { incidents: kept } };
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

const organizations: StepRun = async (deps, job) => {
  const left: string[] = [];
  let removed = 0;
  for (const orgId of job.created.organizationIds) {
    try {
      if ((await deps.serviceDesk.deleteOrganization(orgId)) === 'deleted') removed += 1;
    } catch (error) {
      if (!(error instanceof PermissionError)) throw error;
      left.push(orgId);
    }
  }
  return {
    outcome: ended(left.length, 'not_permitted', removed),
    created: { organizationIds: left },
  };
};

const catalogue: StepRun = async (deps, job) => {
  const stored = await deps.catalogue.get();
  if (
    stored === null ||
    stored.catalogue.services.length + stored.catalogue.customers.length === 0
  ) {
    return { outcome: { status: 'skipped', note: null, count: 0 } };
  }
  if (!isDemoCatalogue(stored.catalogue, deps.demo.catalogue)) {
    return { outcome: { status: 'attention', note: 'edited', count: 0 } };
  }
  await saveAsDemo(
    deps,
    deps.catalogue,
    'catalogue',
    EMPTY_CATALOGUE,
    stored.version,
    job.requestedBy,
  );
  return { outcome: { status: 'done', note: null, count: stored.catalogue.services.length } };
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
