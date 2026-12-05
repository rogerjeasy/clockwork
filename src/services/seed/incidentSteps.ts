import { DEMO_LABEL, type DemoIncidentRole } from '@clockwork/shared';
import { decisionBasis } from '../../domain/classify/basis';
import { canonicalJson } from '../../domain/evidence/chain';
import type { DemoMark, RecordChange } from '../../domain/evidence/changes';
import { demoMarkOf } from '../../domain/evidence/demo';
import { nextHistoryChange, pendingFacts } from '../../domain/seed/history';
import type { DemoIncidentRef, SeedJob } from '../../domain/seed/job';
import { storyIncident, type StoryIncident } from '../../domain/seed/story';
import { AppError, UpstreamUnavailable } from '../../platform/errors';
import { allObligations } from '../evidence/record';
import type { IncidentSnapshot } from '../incident/incidentReader';
import { projectOf, type SeedDeps, type StepRun } from './deps';

// The demo's incidents (F12, ADR-38). Each is created in Jira with the demo
// label, then its evidence is written one change at a time by the app, first
// of all the mark that says it is demo data. Every change is computed from
// the incident as it stands, so a redelivered step carries on where it stopped.

const BUSY = 'Several changes reached a demo incident at once. Try again.';
// Far more changes than any demo incident needs: a guard against a story that never settles.
const MAX_CHANGES = 60;

/** Finds the role's incident: the one the demo made, one it made but did not note, or a new one. */
async function ensureIncident(
  deps: SeedDeps,
  job: SeedJob,
  story: StoryIncident,
): Promise<DemoIncidentRef> {
  const known = job.created.incidents.find((i) => i.role === story.role && i.present);
  if (known) return known;
  const project = projectOf(job);
  // A step stopped between creating the issue and noting it: find it by label and summary.
  const noted = new Set(job.created.incidents.map((i) => i.id));
  const labelled = await deps.demoIssues.findLabelled(project.key, DEMO_LABEL);
  const found = labelled.find((i) => i.summary === story.summary && !noted.has(i.id));
  const issue =
    found ??
    (await deps.creator.create({
      projectKey: project.key,
      issueTypeId: project.issueTypeId,
      summary: story.summary,
      description: story.description.join('\n\n'),
      labels: [DEMO_LABEL],
    }));
  return { role: story.role, id: issue.id, key: issue.key, present: true };
}

type NextChange = (snapshot: IncidentSnapshot, marked: boolean) => RecordChange | null;

/** Appends changes until `next` has none; each lands right after the state it was computed from. */
async function play(deps: SeedDeps, issue: DemoIncidentRef, actor: string, next: NextChange) {
  for (let n = 0; n < MAX_CHANGES; n += 1) {
    const snapshot = await deps.reader.read(issue.key, actor);
    const marked = demoMarkOf(await deps.incidents.chain(issue.id)) !== null;
    const change = next(snapshot, marked);
    if (change === null) return;
    const seq = snapshot.head?.seq ?? 0;
    // One key per position in the chain: a retried write after a crash is found, never doubled.
    const key = `seed-${deps.sha256(`${issue.id}:${String(seq)}`).slice(0, 40)}`;
    await deps.incidents.append({
      issueId: issue.id,
      issueKey: issue.key,
      expectedHead: snapshot.head,
      idempotencyKey: key,
      requestHash: deps.sha256(canonicalJson(change)),
      change,
      actor,
      at: snapshot.now,
    });
  }
  throw new UpstreamUnavailable(BUSY, { retryable: false });
}

/** The story's opening changes: the demo mark, then the affected services, then each fact. */
function opening(deps: SeedDeps, job: SeedJob, story: StoryIncident, actor: string): NextChange {
  const names = new Map(deps.demo.catalogue.services.map((s) => [s.id, s.name]));
  return (snapshot, marked) => {
    const at = snapshot.now;
    if (!marked) {
      const demo: DemoMark = {
        story: 'northwind',
        role: story.role,
        requestedBy: job.requestedBy,
        at,
      };
      return { kind: 'demo_marked', demo } as const;
    }
    if (snapshot.affected === null) {
      const services = story.serviceIds.map((id) => ({ id, name: names.get(id) ?? id }));
      return { kind: 'impact_services', services, reason: null, by: actor, at };
    }
    return pendingFacts(story.facts, snapshot.facts, actor, at)[0] ?? null;
  };
}

/** Decides and files a past incident as its plan says, then stops. */
function history(deps: SeedDeps, story: StoryIncident, actor: string): NextChange {
  return (snapshot) => {
    const classification = deps.reader.classificationOf(snapshot);
    return nextHistoryChange({
      obligations: allObligations(snapshot, deps.regimes),
      regimes: deps.regimes,
      plan: story.plan,
      actor,
      at: snapshot.now,
      // The demo's own facts, recorded with the decision as a reviewed basis.
      basis: (regimeId, entityIds) => {
        const basis = decisionBasis(classification, snapshot.issue.createdAt, regimeId, entityIds);
        return basis && { ...basis, reviewed: true };
      },
      newId: deps.newId,
    });
  };
}

/** Names the demo customer in the live incident's Organizations field, when it is a JSM organisation. */
async function nameCustomer(deps: SeedDeps, issue: DemoIncidentRef, story: StoryIncident) {
  if (story.organization === null) return;
  const stored = await deps.catalogue.get();
  const orgId = stored?.catalogue.customers.find((c) => c.id === story.organization)?.orgId;
  // Best effort: the demo works without it when the field is not on the project's screens.
  if (orgId) await deps.serviceDesk.addToIssue(issue.key, [orgId]).catch(() => undefined);
}

function noted(job: SeedJob, issue: DemoIncidentRef) {
  return {
    incidents: [...job.created.incidents.filter((i) => i.role !== issue.role), issue],
  };
}

const live: StepRun = async (deps, job) => {
  const story = storyIncident(deps.demo.story, 'live');
  const issue = await ensureIncident(deps, job, story);
  const actor = await deps.demoIssues.appAccountId();
  await play(deps, issue, actor, opening(deps, job, story, actor));
  await nameCustomer(deps, issue, story);
  await deps.events.boardChanged(actor);
  return { outcome: { status: 'done', note: null, count: 1 }, created: noted(job, issue) };
};

/** One past incident: opened, decided, filed, resolved, then settled again after resolution. */
async function playPast(deps: SeedDeps, job: SeedJob, role: DemoIncidentRole, actor: string) {
  const story = storyIncident(deps.demo.story, role);
  const issue = await ensureIncident(deps, job, story);
  const both = (s: IncidentSnapshot, marked: boolean) =>
    opening(deps, job, story, actor)(s, marked) ?? history(deps, story, actor)(s, marked);
  await play(deps, issue, actor, both);
  const resolved = !story.resolve || (await deps.demoIssues.resolve(issue.id));
  // Clocks that start at resolution (a final report) are filed too.
  if (resolved) await play(deps, issue, actor, both);
  return { issue, resolved };
}

const past: StepRun = async (deps, job) => {
  const actor = await deps.demoIssues.appAccountId();
  let current = job;
  let unresolved = 0;
  for (const role of ['history_major', 'history_minor'] as const) {
    const { issue, resolved } = await playPast(deps, current, role, actor);
    current = { ...current, created: { ...current.created, ...noted(current, issue) } };
    if (!resolved) unresolved += 1;
  }
  await deps.events.boardChanged(actor);
  const outcome =
    unresolved > 0
      ? ({ status: 'attention', note: 'not_resolved', count: 2 } as const)
      : ({ status: 'done', note: null, count: 2 } as const);
  return { outcome, created: { incidents: current.created.incidents } };
};

const record: StepRun = async (deps, job) => {
  for (const issue of job.created.incidents.filter((i) => i.present)) {
    await deps.recordQueue.incidentChanged(issue.id);
  }
  try {
    // The Jira admin who loaded the demo can open the record space; nobody else is given it.
    await deps.recordSpace.grantAccess(job.requestedBy);
  } catch (error) {
    if (error instanceof AppError && error.retryable) throw error;
    return { outcome: { status: 'attention', note: 'not_connected', count: null } };
  }
  return { outcome: { status: 'done', note: null, count: null } };
};

export const INCIDENT_STEPS = { live, history: past, record } as const;
