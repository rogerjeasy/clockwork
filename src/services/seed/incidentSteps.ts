import { CLOCKWORK_LABELS, DEMO_PROPERTY, type DemoIncidentRole } from '@clockwork/shared';
import { toEpochMs } from '@clockwork/shared/time';
import { decisionBasis } from '../../domain/classify/basis';
import { effectiveAwareness } from '../../domain/awareness/effective';
import { canonicalJson } from '../../domain/evidence/chain';
import type { DemoMark, RecordChange } from '../../domain/evidence/changes';
import { demoMarkOf } from '../../domain/evidence/demo';
import { nextHistoryChange, pendingFacts } from '../../domain/seed/history';
import {
  openIntent,
  type DemoIncidentRef,
  type DemoIntent,
  type SeedJob,
} from '../../domain/seed/job';
import type { DemoStamp } from '../../ports/demoIssues';
import { storyDescription, storyIncident, type StoryIncident } from '../../domain/seed/story';
import { signalsHash } from '../../domain/awareness/assess';
import { statedTimes } from '../../domain/awareness/statedTime';
import { AppError, UpstreamUnavailable, ValidationError } from '../../platform/errors';
import { allObligations } from '../evidence/record';
import type { IncidentSnapshot } from '../incident/incidentReader';
import { projectOf, StepRefused, type SeedDeps, type SeedProgress, type StepRun } from './deps';

// The demo's incidents (F12, ADR-38). Each is created in Jira with the demo
// label and stamp, noted in the job at once, then its evidence is written one
// change at a time by the app, first of all the mark that says it is demo
// data. Every change is computed from the incident as it stands, so a
// redelivered step carries on where it stopped.

const BUSY = 'Several changes reached a demo incident at once. Try again.';
// Far more changes than any demo incident needs: a guard against a story that never settles.
const MAX_CHANGES = 60;
// The story every demo mark and stamp names.
const DEMO_STORY_ID = 'northwind' as const;

/**
 * The issue a stopped step had Jira create for this intent but never noted:
 * the one issue the app created in the project whose stamp, read as the app,
 * carries the intent's nonce. The label plays no part: the create may have
 * stopped before Jira set it.
 */
async function stopped(deps: SeedDeps, job: SeedJob, intent: DemoIntent) {
  const found = await deps.demoIssues.findStamped(projectOf(job).key, intent.nonce);
  return found.length === 1 ? found[0] : undefined;
}

/**
 * Creates the role's incident, stamped as the demo's in the create call itself,
 * after saving the intent that names its stamp.
 */
async function create(
  deps: SeedDeps,
  job: SeedJob,
  story: StoryIncident,
  progress: SeedProgress,
): Promise<{ readonly intent: DemoIntent; readonly issue: { id: string; key: string } }> {
  const project = projectOf(job);
  const intent: DemoIntent = { role: story.role, nonce: deps.newId() };
  await progress.intend(intent);
  const stamp: DemoStamp = {
    seedRunId: job.runId,
    story: DEMO_STORY_ID,
    role: intent.role,
    nonce: intent.nonce,
  };
  const issue = await deps.creator
    .create({
      projectKey: project.key,
      issueTypeId: project.issueTypeId,
      summary: story.summary,
      // The note's times are read from the clock now; Jira stamps the issue moments later.
      description: storyDescription(story, deps.now()),
      labels: [CLOCKWORK_LABELS.demo],
      properties: [{ key: DEMO_PROPERTY, value: stamp }],
    })
    .catch((error: unknown) => {
      // The project asks for a field the demo cannot fill: say which, in Jira's words.
      if (error instanceof ValidationError) throw new StepRefused('required_field', error.message);
      throw error;
    });
  return { intent, issue };
}

/**
 * The role's incident: the one the job noted, the one a stopped step had
 * created for its saved intent, or a new one. The intent is saved before Jira
 * is asked and the incident is noted as soon as it exists, so the demo owns
 * only issues it can name (ADR-38).
 */
async function ensureIncident(
  deps: SeedDeps,
  job: SeedJob,
  story: StoryIncident,
  progress: SeedProgress,
): Promise<DemoIncidentRef> {
  const known = job.created.incidents.find((i) => i.role === story.role && i.present);
  if (known) return known;
  const saved = openIntent(job, story.role);
  const found = saved ? await stopped(deps, job, saved) : null;
  const { intent, issue } =
    saved && found ? { intent: saved, issue: found } : await create(deps, job, story, progress);
  const incident = {
    role: story.role,
    id: issue.id,
    key: issue.key,
    present: true,
    nonce: intent.nonce,
  };
  await progress.note(incident);
  return incident;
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
        story: DEMO_STORY_ID,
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

/**
 * Records awareness corrected to the responder's page before the first
 * decision (F13), as a Compliance Owner would after reviewing the signs.
 */
function awareness(deps: SeedDeps, story: StoryIncident, actor: string): NextChange {
  return (snapshot) => {
    const { issue, records } = snapshot;
    if (!story.correctAwareness || records.awareness || records.decisions.length > 0) return null;
    const text = storyDescription(story, issue.createdAt);
    const stated = statedTimes(text, issue.createdAt)[0];
    if (!stated || toEpochMs(stated.at) >= toEpochMs(issue.createdAt)) return null;
    const signal = {
      id: `description:${issue.id}:${String(stated.index)}`,
      kind: 'stated.time',
      source: 'comment',
      at: stated.at,
    } as const;
    const hash = signalsHash(
      [{ ...signal, strength: 'person', who: null, summary: '', link: null }],
      deps.sha256,
    );
    return {
      kind: 'awareness',
      statement: {
        id: deps.newId(),
        outcome: 'corrected',
        at: stated.at,
        previousAt: issue.createdAt,
        recordedAt: snapshot.now,
        recordedBy: actor,
        reason:
          'Demo data: the on-call engineer was paged by the tokenisation alert before the ticket was raised; awareness runs from the page.',
        signals: [{ ...signal, link: null }],
        seenSignalIds: [signal.id],
        unavailableSources: [],
        signalsHash: hash,
      },
    };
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
      // The demo's own facts, recorded with the decision; the app reviewed nothing, so it says so.
      basis: (regimeId, entityIds) => {
        const basis = decisionBasis(
          classification,
          effectiveAwareness(snapshot.issue.createdAt, snapshot.records),
          regimeId,
          entityIds,
        );
        return basis;
      },
      newId: deps.newId,
    });
  };
}

// The organisation is a nicety: Impact names the customer either way, from the
// catalogue. A site that refuses it is told what to do, never shown "Done".
const CUSTOMER_NOT_NAMED = (customer: string, issueKey: string) =>
  `Jira would not add ${customer} to the Organizations field of ${issueKey}, usually because the field is not on the Incident work type's screens. Add it there by hand to see it in Jira; Clockwork's Impact tab names the customer either way.`;

/**
 * Names the demo customer in the live incident's Organizations field, when it
 * is a JSM organisation (the organisations step says when it is not). Answers
 * what a person must do instead when Jira will not, or the site has no field.
 */
async function nameCustomer(
  deps: SeedDeps,
  issue: DemoIncidentRef,
  story: StoryIncident,
): Promise<string | null> {
  if (story.organization === null) return null;
  const stored = await deps.catalogue.get();
  const customer = stored?.catalogue.customers.find((c) => c.id === story.organization);
  if (!customer?.orgId) return null;
  const named = await deps.serviceDesk
    .addToIssue(issue.key, [customer.orgId])
    .catch((error: unknown) => {
      // An outage is tried again with the step; a refusal is the site's configuration.
      if (error instanceof AppError && error.retryable) throw error;
      return 'refused' as const;
    });
  return named === 'set' ? null : CUSTOMER_NOT_NAMED(customer.name, issue.key);
}

const live: StepRun = async (deps, job, progress) => {
  const story = storyIncident(deps.demo.story, 'live');
  const issue = await ensureIncident(deps, job, story, progress);
  const actor = await deps.demoIssues.appAccountId();
  await play(deps, issue, actor, opening(deps, job, story, actor));
  const unnamed = await nameCustomer(deps, issue, story);
  await deps.events.boardChanged(actor);
  return {
    outcome:
      unnamed === null
        ? { status: 'done', note: null, count: 1 }
        : { status: 'attention', note: 'not_permitted', count: 1, detail: unnamed },
  };
};

/** One past incident: opened, decided, filed, resolved, then settled again after resolution. */
async function playPast(
  deps: SeedDeps,
  job: SeedJob,
  progress: SeedProgress,
  role: DemoIncidentRole,
  actor: string,
) {
  const story = storyIncident(deps.demo.story, role);
  const issue = await ensureIncident(deps, job, story, progress);
  const both = (s: IncidentSnapshot, marked: boolean) =>
    opening(deps, job, story, actor)(s, marked) ??
    awareness(deps, story, actor)(s, marked) ??
    history(deps, story, actor)(s, marked);
  await play(deps, issue, actor, both);
  const resolved = !story.resolve || (await deps.demoIssues.resolve(issue.id));
  // Clocks that start at resolution (a final report) are filed too.
  if (resolved) await play(deps, issue, actor, both);
  return resolved;
}

const past: StepRun = async (deps, job, progress) => {
  const actor = await deps.demoIssues.appAccountId();
  let unresolved = 0;
  for (const role of ['history_major', 'history_minor'] as const) {
    if (!(await playPast(deps, job, progress, role, actor))) unresolved += 1;
  }
  await deps.events.boardChanged(actor);
  const outcome =
    unresolved > 0
      ? ({ status: 'attention', note: 'not_resolved', count: 2 } as const)
      : ({ status: 'done', note: null, count: 2 } as const);
  return { outcome };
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
