import {
  DEFAULT_DRILL_COMPRESSION,
  DRILL_COMPRESSIONS,
  virtualInstant,
} from '@clockwork/shared/clock';
import type { DrillSummary } from '@clockwork/shared';
import type { EntityProfile } from '@clockwork/shared/rules';
import { addHours } from '@clockwork/shared/time';
import { allows } from '../../domain/access/policy';
import {
  DRILL_LABEL,
  drillIncident,
  drillScenario,
  type DrillScenario,
} from '../../domain/drill/scenarios';
import { canonicalJson } from '../../domain/evidence/chain';
import { NotFoundError, PermissionError, ValidationError } from '../../platform/errors';
import type { AccessPort } from '../../ports/access';
import type { DrillQueuePort } from '../../ports/drillQueue';
import type { DrillStorePort, StoredDrill } from '../../ports/drillStore';
import type { ImpactCataloguePort } from '../../ports/impactCatalogue';
import type { IncidentCreator, IncidentProject } from '../../ports/incidentCreator';
import type { JiraPort } from '../../ports/jira';
import { validateFact } from '../classify/factRules';
import {
  drillSummary,
  isLive,
  recordOnce,
  startOf,
  type LedgerDeps,
  type LiveDrill,
} from './ledger';

/** How long a drill may run in real time before it stops on its own (ADR-39). */
export const MAX_DRILL_HOURS = 1.5;
/** The drill queue's beat: how often a running drill's clocks are evaluated. */
export const BEAT_SECONDS = 15;

/** What starting a drill takes: the Drills page, or Rovo's `cw-simulate`, which may leave all but the scenario out. */
export interface DrillStartInput {
  readonly scenario: string;
  readonly entityId?: string | undefined;
  readonly compression?: number | undefined;
  readonly projectKey?: string | undefined;
  /** The page sends one; a Rovo call without one starts a new drill each time. */
  readonly idempotencyKey?: string | undefined;
}

export interface DrillCaller {
  readonly accountId: string;
}

export interface DrillStartDeps extends LedgerDeps {
  /** Acts as the caller, so Jira's Create issues permission applies. */
  readonly creator: IncidentCreator;
  /** Acts as the caller: reads the created incident's Created time. */
  readonly jira: Pick<JiraPort, 'getIssue'>;
  readonly access: Pick<AccessPort, 'forProject'>;
  readonly catalogue: Pick<ImpactCataloguePort, 'get'>;
  readonly queue: DrillQueuePort;
  readonly drills: DrillStorePort;
  readonly newId: () => string;
  readonly now: () => string;
}

const COPY = {
  scenario: 'There is no drill scenario with this id.',
  compression: `Choose how fast the clocks run: ${DRILL_COMPRESSIONS.map(String).join(', ')} times real time.`,
  profile: 'Set up the entity profile before running a drill: it decides which clocks start.',
  entity: 'This legal entity is not in the entity profile.',
  project: 'There is no project with an incident issue type where you can create issues.',
  permission: 'Only Compliance Owners and Jira admins can run drills in this project.',
  keyReused:
    'This request was already used to start a different drill. Reopen the form and try again.',
} as const;

function checkInput(input: DrillStartInput, profile: EntityProfile | null) {
  const scenario = drillScenario(input.scenario);
  if (!scenario) throw new ValidationError(COPY.scenario);
  const compression = input.compression ?? DEFAULT_DRILL_COMPRESSION;
  if (!(DRILL_COMPRESSIONS as readonly number[]).includes(compression))
    throw new ValidationError(COPY.compression);
  if (!profile) throw new ValidationError(COPY.profile);
  const entityId = input.entityId ?? null;
  if (entityId !== null && !profile.entities.some((entity) => entity.id === entityId))
    throw new ValidationError(COPY.entity);
  return { scenario, compression, entityId, profile };
}

/** Starts drills (F10): creates the incident, records how its time runs, and starts its beat. */
export function createDrillStarter(deps: DrillStartDeps) {
  async function mayRun(accountId: string, projectKey: string) {
    return allows('drill.run', await deps.access.forProject({ accountId, projectKey }));
  }

  async function projectFor(input: DrillStartInput, accountId: string): Promise<IncidentProject> {
    const projects = await deps.creator.incidentProjects();
    if (input.projectKey !== undefined) {
      const named = projects.find((project) => project.key === input.projectKey);
      if (!named) throw new NotFoundError(COPY.project);
      if (!(await mayRun(accountId, named.key))) throw new PermissionError(COPY.permission);
      return named;
    }
    // Rovo may leave the project out: the first one the caller may run a drill in.
    for (const project of projects) if (await mayRun(accountId, project.key)) return project;
    throw projects.length === 0
      ? new NotFoundError(COPY.project)
      : new PermissionError(COPY.permission);
  }

  async function openIncident(
    drill: StoredDrill,
    scenario: DrillScenario,
    project: IncidentProject,
  ): Promise<LiveDrill> {
    if (isLive(drill)) return drill;
    const { summary, description } = drillIncident(scenario, drill.compression);
    const created = await deps.creator.create({
      projectKey: project.key,
      issueTypeId: project.issueTypeId,
      summary,
      description,
      labels: [DRILL_LABEL],
    });
    // Awareness is the incident's Created time, so it is also where the drill's time begins.
    const { createdAt } = await deps.jira.getIssue(created.key);
    const issue = { id: created.id, key: created.key, summary };
    const run = { startedAt: createdAt, stopsBy: addHours(createdAt, MAX_DRILL_HOURS) };
    await deps.drills.attachIssue(drill.id, issue, run);
    return { ...drill, status: 'running', issue, run };
  }

  async function recordSetting(drill: LiveDrill, scenario: DrillScenario, profile: EntityProfile) {
    const start = startOf(drill);
    const by = drill.startedBy;
    const timeline = { ...drill.run, compression: drill.compression, stopsAt: drill.run.stopsBy };
    const at = () => virtualInstant(timeline, deps.now());
    await recordOnce(deps, drill.issue, `${drill.id}|start`, () => ({
      change: { kind: 'drill_started', drill: start },
      actor: by,
      at: start.startedAt,
    }));
    // What the team knows at the start, entered as anyone would enter it.
    for (const [index, fact] of scenario.facts.entries()) {
      const entry = validateFact(
        {
          path: fact.path,
          entityId: null,
          entry: {
            kind: 'value',
            value: typeof fact.value === 'object' ? [...fact.value] : fact.value,
          },
          note: null,
          idempotencyKey: drill.id,
        },
        profile,
      );
      await recordOnce(deps, drill.issue, `${drill.id}|fact|${String(index)}`, () => ({
        change: {
          kind: 'fact',
          fact: { path: fact.path, entityId: null, entry, note: null, by, at: at() },
        },
        actor: by,
        at: at(),
      }));
    }
    const catalogue = (await deps.catalogue.get())?.catalogue.services ?? [];
    const services = catalogue.filter((service) => scenario.services.includes(service.id));
    if (services.length > 0) {
      await recordOnce(deps, drill.issue, `${drill.id}|services`, () => ({
        change: {
          kind: 'impact_services',
          services: services.map(({ id, name }) => ({ id, name })),
          reason: null,
          by,
          at: at(),
        },
        actor: by,
        at: at(),
      }));
    }
  }

  return {
    /** Starts a drill, or answers with the one this idempotency key already started. */
    async start(input: DrillStartInput, caller: DrillCaller): Promise<DrillSummary> {
      const { scenario, compression, entityId, profile } = checkInput(
        input,
        await deps.profiles.get(),
      );
      const project = await projectFor(input, caller.accountId);
      const request = { scenario: scenario.id, projectKey: project.key, entityId, compression };
      const requestHash = deps.sha256(canonicalJson({ ...request, by: caller.accountId }));
      const id = deps.newId();
      const reserved = await deps.drills.reserve({
        id,
        ...request,
        startedBy: caller.accountId,
        createdAt: deps.now(),
        idempotencyKey: input.idempotencyKey ?? id,
        requestHash,
      });
      if (reserved.outcome === 'exists' && reserved.requestHash !== requestHash)
        throw new ValidationError(COPY.keyReused);
      const stored: StoredDrill =
        reserved.outcome === 'exists'
          ? reserved.drill
          : {
              id,
              ...request,
              status: 'starting',
              startedBy: caller.accountId,
              createdAt: deps.now(),
              issue: null,
              run: null,
              end: null,
              report: null,
              beat: 0,
              beatAt: null,
            };
      const drill = await openIncident(stored, scenario, project);
      if (drill.status === 'running') {
        await recordSetting(drill, scenario, profile);
        // Beat 1 follows beat 0; a repeat is dropped by the compare-and-set.
        if (drill.beat === 0) await deps.queue.beat(drill.id, 1, BEAT_SECONDS);
      }
      return drillSummary(drill);
    },
  };
}

export type DrillStarter = ReturnType<typeof createDrillStarter>;
