import { CLOCKWORK_LABELS } from '@clockwork/shared';
import { DEFAULT_DRILL_COMPRESSION, DRILL_COMPRESSIONS } from '@clockwork/shared/clock';
import type { DrillSummary } from '@clockwork/shared';
import type { EntityProfile } from '@clockwork/shared/rules';
import { toEpochMs } from '@clockwork/shared/time';
import { allows } from '../../domain/access/policy';
import {
  DRILL_PROPERTY,
  drillIncident,
  drillScenario,
  type DrillScenario,
} from '../../domain/drill/scenarios';
import { canonicalJson } from '../../domain/evidence/chain';
import {
  NotFoundError,
  PermissionError,
  UpstreamUnavailable,
  ValidationError,
} from '../../platform/errors';
import type { AccessPort } from '../../ports/access';
import type { DrillIssue, StoredDrill } from '../../ports/drillStore';
import type { IncidentCreator, IncidentProjectRef } from '../../ports/incidentCreator';
import { knownIncident, setUpDrill, START_LEASE_MS, type DrillOpenDeps } from './drillOpen';
import { drillSummary, isLive } from './ledger';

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

export interface DrillStartDeps extends DrillOpenDeps {
  /** Acts as the caller, so Jira's Create issues permission applies. */
  readonly creator: IncidentCreator;
  readonly access: Pick<AccessPort, 'forProject'>;
  readonly newId: () => string;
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
  starting: 'This drill is still starting. Try again in a moment.',
  abandoned: 'This drill could not start. Reopen the form to start a new one.',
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

  async function projectFor(
    input: DrillStartInput,
    accountId: string,
  ): Promise<IncidentProjectRef> {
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

  /**
   * The drill's incident: the one it has, or a new one. Only the caller holding
   * the start's lease creates it, stamped with the drill's id as Jira creates
   * it, and records it at once; a retry adopts it by that stamp (ADR-39).
   */
  async function incidentFor(
    drill: StoredDrill,
    scenario: DrillScenario,
    project: IncidentProjectRef,
  ): Promise<DrillIssue> {
    const known = await knownIncident(deps, drill);
    if (known) return known;
    const now = deps.now();
    const staleBefore = new Date(toEpochMs(now) - START_LEASE_MS).toISOString();
    if (!(await deps.drills.leaseStart(drill.id, now, staleBefore)))
      throw new UpstreamUnavailable(COPY.starting);
    const { summary, description } = drillIncident(scenario, drill.compression);
    const created = await deps.creator.create({
      projectKey: project.key,
      issueTypeId: project.issueTypeId,
      summary,
      description,
      labels: [CLOCKWORK_LABELS.drill],
      properties: [{ key: DRILL_PROPERTY, value: { drillId: drill.id } }],
    });
    const issue = { id: created.id, key: created.key, summary };
    return (await deps.drills.recordIssue(drill.id, issue)) ?? issue;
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
      if (stored.status === 'ended' && !isLive(stored)) throw new ValidationError(COPY.abandoned);
      const issue = isLive(stored) ? stored.issue : await incidentFor(stored, scenario, project);
      const drill = await setUpDrill(deps, stored, issue, scenario, profile);
      return drillSummary(drill);
    },
  };
}

export type DrillStarter = ReturnType<typeof createDrillStarter>;
