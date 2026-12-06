import { allows } from '../../domain/access/policy';
import { verifyChain, type Hasher } from '../../domain/evidence/chain';
import type { ChainStatus } from '../../domain/evidence/report';
import {
  timelineEntry,
  type EntryDetail,
  type StoredEvent,
  type TimelineContext,
} from '../../domain/evidence/timeline';
import { evaluate } from '../../domain/evaluate';
import { replay } from '../../domain/evidence/replay';
import {
  counterpartName,
  obligationTitle,
  type ObligationView,
} from '../../domain/obligations/view';
import { PermissionError } from '../../platform/errors';
import type { JiraPort, JiraUser } from '../../ports/jira';
import { EVIDENCE_COPY, MAX_REPLAY_STEPS, type ReplayView } from '@clockwork/shared';
import type { EntityProfile, Regime } from '@clockwork/shared/rules';
import type { IncidentSnapshot } from '../incident/incidentReader';
import { effectiveAwareness } from '../../domain/awareness/effective';

// What the Evidence tab and the evidence pack both read from an incident (F7):
// the obligations to name events by, the chain as verified, and people's names.

/** Refuses a caller without an evidence role (F7 V1); the handler checks the same policy first. */
export function assertEvidenceAccess(snapshot: IncidentSnapshot): void {
  if (!allows('evidence.view', snapshot.access)) throw new PermissionError();
}

/** Every obligation the engine evaluates, those found not required included; none without a profile. */
export function allObligations(
  snapshot: IncidentSnapshot,
  regimes: readonly Regime[],
): readonly ObligationView[] {
  if (!snapshot.profile) return [];
  return evaluate({
    profile: snapshot.profile,
    regimes,
    incident: {
      awarenessAt: effectiveAwareness(snapshot.issue.createdAt, snapshot.records),
      ...snapshot.records,
    },
    now: snapshot.now,
  }).obligations;
}

/** How the record names obligations and entities the events refer to by id. */
export function timelineContext(
  profile: EntityProfile | null,
  regimes: readonly Regime[],
  obligations: readonly ObligationView[],
): TimelineContext {
  const entities = new Map(profile?.entities.map((e) => [e.id, e.name]) ?? []);
  // A group's entities owe the same notice to different regulators, so the
  // record names the entity too, as the Drafts tab does.
  const titles = new Map(
    obligations.map((o) => {
      const entity = o.entityId === null ? undefined : entities.get(o.entityId);
      return [o.key, entity ? `${obligationTitle(o)}, ${entity}` : obligationTitle(o)];
    }),
  );
  return {
    regimes,
    obligationTitle: (key) => titles.get(key) ?? key,
    entityName: (id) => entities.get(id) ?? id,
  };
}

/** The chain as verification finds it: every stored hash recomputed (F7 V6). */
export function chainStatus(events: readonly StoredEvent[], sha256: Hasher): ChainStatus {
  const last = events.at(-1);
  if (!last) return { status: 'empty' };
  const verdict = verifyChain(events, sha256);
  if (verdict.valid) return { status: 'valid', events: events.length, headHash: last.hash };
  return {
    status: 'broken',
    events: events.length,
    brokenAt: verdict.brokenAt,
    reason: verdict.reason,
  };
}

/** Everyone the entries name: who acted and who was asked. */
export function accountsIn(
  entries: readonly { readonly actor: string | null; readonly details: readonly EntryDetail[] }[],
): string[] {
  const ids = entries.flatMap((entry) => [
    ...(entry.actor === null ? [] : [entry.actor]),
    ...entry.details.flatMap((detail) => (detail.kind === 'people' ? detail.accountIds : [])),
  ]);
  return [...new Set(ids)];
}

/** Names from Jira, as a courtesy: null when Jira will not say, and the record keeps account ids. */
export async function namesOf(
  jira: JiraPort,
  accountIds: readonly string[],
): Promise<readonly JiraUser[] | null> {
  if (accountIds.length === 0) return [];
  return jira.getUsers(accountIds).catch(() => null);
}

/**
 * Names everyone the events mention, for a file: Clockwork itself as such, and
 * the account id when Jira will not say.
 */
export async function recordNamer(
  jira: JiraPort,
  events: readonly StoredEvent[],
  context: TimelineContext,
): Promise<(accountId: string) => string> {
  const entries = events.map((event) => timelineEntry(event, context));
  const people = (await namesOf(jira, accountsIn(entries))) ?? [];
  return (id) =>
    id === 'system'
      ? EVIDENCE_COPY.system
      : (people.find((p) => p.accountId === id)?.displayName ?? id);
}

/**
 * The clocks after each recorded event (F7.4), as the Evidence tab and the
 * evidence pack's replay.json both show them.
 */
export function replayView(
  snapshot: IncidentSnapshot,
  events: readonly StoredEvent[],
  regimes: readonly Regime[],
  obligations: readonly ObligationView[],
): ReplayView {
  const shown = events.slice(0, MAX_REPLAY_STEPS);
  const result = replay({
    events: shown,
    createdAt: snapshot.issue.createdAt,
    profile: snapshot.profile,
    regimes,
    context: timelineContext(snapshot.profile, regimes, obligations),
  });
  const entities = new Map(snapshot.profile?.entities.map((e) => [e.id, e.name]) ?? []);
  return {
    issueKey: snapshot.issue.key,
    steps: result.steps.map((step) => ({ ...step, clocks: [...step.clocks] })),
    obligations: result.obligations.map((obligation) => ({
      key: obligation.key,
      title: obligationTitle(obligation),
      entity: obligation.entityId === null ? null : (entities.get(obligation.entityId) ?? null),
      counterpart: counterpartName(obligation),
    })),
    omitted: events.length - shown.length,
  };
}
