import type { DrillReport, DrillSummary } from '@clockwork/shared';
import type { Regime } from '@clockwork/shared/rules';
import { drillMark, incidentNow, type DrillRecord } from '../../domain/drill/drill';
import { drillReport } from '../../domain/drill/report';
import { drillScenarioTitle } from '../../domain/drill/scenarios';
import { evaluate } from '../../domain/evaluate';
import type { Hasher } from '../../domain/evidence/chain';
import type { RecordChange } from '../../domain/evidence/changes';
import { UpstreamUnavailable } from '../../platform/errors';
import type { DrillIssue, DrillStop, DrillStorePort, StoredDrill } from '../../ports/drillStore';
import type { IncidentStorePort, LoadedIncident } from '../../ports/incidentStore';
import type { ProfileStorePort } from '../../ports/profileStore';

// What starting, driving and ending a drill share (F10, ADR-39): writing the
// drill's own events to its incident's chain, and closing it with its report.

export interface LedgerDeps {
  readonly incidents: IncidentStorePort;
  readonly drills: DrillStorePort;
  readonly profiles: Pick<ProfileStorePort, 'get'>;
  readonly regimes: readonly Regime[];
  readonly sha256: Hasher;
}

/** The actor of what Clockwork does on its own: a drill completing or timing out. */
export const SYSTEM_ACTOR = 'system';
const ATTEMPTS = 3;

/** A drill whose incident exists: running or ended. */
export type LiveDrill = StoredDrill & {
  readonly issue: DrillIssue;
  readonly run: NonNullable<StoredDrill['run']>;
};

export const isLive = (drill: StoredDrill): drill is LiveDrill =>
  drill.issue !== null && drill.run !== null && drill.status !== 'starting';

/**
 * Appends one of the drill's own events under a key derived from the drill, so
 * a retried start or a repeated end writes it once. `at` is the incident's time.
 */
export async function recordOnce(
  deps: LedgerDeps,
  issue: DrillIssue,
  name: string,
  change: (loaded: LoadedIncident) => { change: RecordChange; actor: string; at: string } | null,
): Promise<void> {
  const idempotencyKey = deps.sha256(`drill|${name}`);
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    if (await deps.incidents.findApplied(idempotencyKey)) return;
    const loaded = await deps.incidents.load(issue.id);
    const next = change(loaded);
    if (next === null) return;
    const outcome = await deps.incidents.append({
      issueId: issue.id,
      issueKey: issue.key,
      expectedHead: loaded.head,
      idempotencyKey,
      requestHash: idempotencyKey,
      ...next,
    });
    if (outcome !== 'conflict') return;
  }
  throw new UpstreamUnavailable();
}

/** The report of a drill from its incident as it stands, at its virtual time. */
export async function reportOf(
  deps: LedgerDeps,
  issue: DrillIssue,
  record: DrillRecord,
  realNow: string,
): Promise<DrillReport> {
  const [loaded, events, profile] = await Promise.all([
    deps.incidents.load(issue.id),
    deps.incidents.chain(issue.id),
    deps.profiles.get(),
  ]);
  const endedAt = incidentNow({ drill: record }, realNow);
  const awarenessAt = record.start.startedAt;
  const obligations = profile
    ? evaluate({
        profile,
        regimes: deps.regimes,
        incident: { awarenessAt, ...loaded.records },
        now: endedAt,
      }).obligations
    : [];
  return drillReport({
    awarenessAt,
    endedAt,
    obligations,
    decisions: loaded.records.decisions,
    submissions: loaded.records.submissions,
    drafts: loaded.drafts,
    approvals: loaded.approvals,
    events: events.map(({ change, at }) => ({ change, at })),
  });
}

/**
 * Ends a drill: records `drill.ended` on its chain unless it already ended
 * there (the chain's first end wins), then writes the report to the register.
 */
export async function concludeDrill(
  deps: LedgerDeps,
  drill: LiveDrill,
  stop: DrillStop,
  by: string,
): Promise<StoredDrill> {
  const { issue } = drill;
  await recordOnce(deps, issue, `${drill.id}|end`, (loaded) =>
    loaded.records.drill?.end === null
      ? {
          change: {
            kind: 'drill_ended',
            end: { drillId: drill.id, reason: stop.reason, endedAt: stop.endedAt, by },
          },
          actor: by,
          at: incidentNow(loaded.records, stop.endedAt),
        }
      : null,
  );
  // The chain is the record; the register stands in only if the start never reached it.
  const chained = (await deps.incidents.load(issue.id)).records.drill;
  const ended = chained?.end ?? { drillId: drill.id, ...stop, by };
  const record: DrillRecord = { start: chained?.start ?? startOf(drill), end: ended };
  const end: DrillStop = { reason: ended.reason, endedAt: ended.endedAt };
  const report = await reportOf(deps, issue, record, end.endedAt);
  await deps.drills.finish(drill.id, end, report);
  return { ...drill, status: 'ended', end, report };
}

/** The drill's start, as the register holds it. */
export function startOf(drill: LiveDrill): DrillRecord['start'] {
  return {
    id: drill.id,
    scenario: drill.scenario,
    compression: drill.compression,
    startedAt: drill.run.startedAt,
    stopsBy: drill.run.stopsBy,
    entityIds: drill.entityId === null ? null : [drill.entityId],
    by: drill.startedBy,
  };
}

/** How the Drills page shows a drill. */
export function drillSummary(drill: LiveDrill): DrillSummary {
  const record: DrillRecord = {
    start: startOf(drill),
    end: drill.end && { drillId: drill.id, ...drill.end, by: '' },
  };
  return {
    id: drill.id,
    scenario: { id: drill.scenario, title: drillScenarioTitle(drill.scenario) },
    issueKey: drill.issue.key,
    summary: drill.issue.summary,
    projectKey: drill.projectKey,
    entityIds: record.start.entityIds && [...record.start.entityIds],
    startedBy: drill.startedBy,
    mark: drillMark(record),
    status: drill.status === 'ended' ? 'ended' : 'running',
    endReason: drill.end?.reason ?? null,
    endedAt: drill.end?.endedAt ?? null,
    report: drill.report,
  };
}
