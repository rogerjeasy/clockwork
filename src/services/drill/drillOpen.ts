import { virtualInstant } from '@clockwork/shared/clock';
import type { EntityProfile } from '@clockwork/shared/rules';
import { addHours } from '@clockwork/shared/time';
import type { DrillScenario } from '../../domain/drill/scenarios';
import type { DrillIncidentFinder } from '../../ports/drillIncidentFinder';
import type { DrillQueuePort } from '../../ports/drillQueue';
import type { DrillIssue, StoredDrill } from '../../ports/drillStore';
import type { ImpactCataloguePort } from '../../ports/impactCatalogue';
import type { JiraPort } from '../../ports/jira';
import { validateFact } from '../classify/factRules';
import { isLive, recordOnce, startOf, type LedgerDeps, type LiveDrill } from './ledger';

// Setting a drill up once its incident exists (F10, ADR-39), shared by the
// start and by the watchdog that finishes a start whose caller went away.

/** How long a drill may run in real time before it stops on its own (ADR-39). */
export const MAX_DRILL_HOURS = 1.5;
/** The drill queue's beat at its slowest: how often a running drill is evaluated. */
export const BEAT_SECONDS = 15;
/**
 * A start holds its lease this long: a caller still creating the incident is
 * never raced, and one that went away is taken over after it.
 */
export const START_LEASE_MS = 2 * 60_000;

/**
 * Schedules a beat, trying once more if the push fails: a lost push breaks the
 * chain until the watchdog's next run, minutes of the drill's time.
 */
export async function pushBeat(
  queue: DrillQueuePort,
  drillId: string,
  beat: number,
  delaySeconds: number,
): Promise<void> {
  try {
    await queue.beat(drillId, beat, delaySeconds);
  } catch {
    await queue.beat(drillId, beat, delaySeconds);
  }
}

export interface DrillOpenDeps extends LedgerDeps {
  /** Reads the incident's Created time, where the drill's time begins. */
  readonly jira: Pick<JiraPort, 'getIssue'>;
  /** Acts as the app: finds an incident Jira created for a start that was lost. */
  readonly finder: DrillIncidentFinder;
  readonly catalogue: Pick<ImpactCataloguePort, 'get'>;
  readonly queue: DrillQueuePort;
  readonly now: () => string;
}

/**
 * The incident a starting drill already has: the one it recorded, or one Jira
 * created for it whose answer was lost, found by its stamp and recorded now.
 */
export async function knownIncident(
  deps: Pick<DrillOpenDeps, 'finder' | 'drills'>,
  drill: StoredDrill,
): Promise<DrillIssue | null> {
  if (drill.issue) return drill.issue;
  const found = await deps.finder.find(drill.projectKey, drill.id);
  if (!found) return null;
  return (await deps.drills.recordIssue(drill.id, found)) ?? found;
}

/**
 * Sets a drill up on its incident: when its time begins, what the team knows
 * at the start, and its first beat. Every step is idempotent, so a retried
 * start or the watchdog may run it again.
 */
export async function setUpDrill(
  deps: DrillOpenDeps,
  drill: StoredDrill,
  issue: DrillIssue,
  scenario: DrillScenario,
  profile: EntityProfile,
): Promise<LiveDrill> {
  const live = isLive(drill) ? drill : await attach(deps, drill, issue);
  await recordSetting(deps, live, scenario, profile);
  // Beat 1 follows beat 0; a repeat is dropped by the compare-and-set.
  if (live.beat === 0) await pushBeat(deps.queue, live.id, 1, BEAT_SECONDS);
  return live;
}

async function attach(
  deps: DrillOpenDeps,
  drill: StoredDrill,
  issue: DrillIssue,
): Promise<LiveDrill> {
  // Awareness is the incident's Created time, so it is also where the drill's time begins.
  const { createdAt } = await deps.jira.getIssue(issue.key);
  const run = { startedAt: createdAt, stopsBy: addHours(createdAt, MAX_DRILL_HOURS) };
  await deps.drills.attachIssue(drill.id, issue, run);
  return { ...drill, status: 'running', issue, run };
}

async function recordSetting(
  deps: DrillOpenDeps,
  drill: LiveDrill,
  scenario: DrillScenario,
  profile: EntityProfile,
) {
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
