import type { EntityProfile, Regime } from '@clockwork/shared/rules';
import { effectiveAwareness } from '../awareness/effective';
import { incidentNow } from '../drill/drill';
import { evaluate } from '../evaluate';
import type { ObligationState, ObligationView } from '../obligations/view';
import { foldChanges, type RecordChange } from './changes';
import {
  timelineEntry,
  type EntryCategory,
  type StoredEvent,
  type TimelineContext,
} from './timeline';

// The supervisor's replay (F7.4): the clocks rebuilt as they stood right after
// each recorded event, from the chain alone. The engine is deterministic
// (ADR-4), so the same events always give the same clocks: a reviewer can
// see what the team knew, and what it owed, at every step.

/** One obligation as it stood at a step. */
export interface ReplayClock {
  readonly key: string;
  readonly state: ObligationState;
  readonly dueAt: string | null;
}

/** The incident right after one event. */
export interface ReplayStep {
  readonly seq: number;
  /** When the event was recorded. */
  readonly at: string;
  /** The instant the clocks are read at: the event's own, on a drill's timeline for a drill. */
  readonly asOf: string;
  readonly title: string;
  readonly category: EntryCategory;
  readonly awarenessAt: string;
  readonly clocks: readonly ReplayClock[];
}

export interface ReplayInput {
  readonly events: readonly StoredEvent[];
  readonly createdAt: string;
  readonly profile: EntityProfile | null;
  readonly regimes: readonly Regime[];
  readonly context: TimelineContext;
}

export interface Replay {
  readonly steps: readonly ReplayStep[];
  /** Every obligation that appears at some step, as named now. */
  readonly obligations: readonly ObligationView[];
}

/** The clocks after every event, oldest first. */
export function replay(input: ReplayInput): Replay {
  const changes: RecordChange[] = [];
  const named = new Map<string, ObligationView>();
  const steps = input.events.map((event): ReplayStep => {
    if (event.change) changes.push(event.change);
    const records = foldChanges(changes);
    const awarenessAt = effectiveAwareness(input.createdAt, records);
    const asOf = incidentNow(records, event.at);
    const obligations = input.profile
      ? evaluate({
          profile: input.profile,
          regimes: input.regimes,
          incident: { awarenessAt, ...records },
          now: asOf,
        }).obligations
      : [];
    for (const obligation of obligations) named.set(obligation.key, obligation);
    const entry = timelineEntry(event, input.context);
    return {
      seq: event.seq,
      at: event.at,
      asOf,
      title: entry.title,
      category: entry.category,
      awarenessAt,
      clocks: obligations
        .filter((obligation) => obligation.state !== 'not_required')
        .map(({ key, state, dueAt }) => ({ key, state, dueAt })),
    };
  });
  return { steps, obligations: [...named.values()] };
}
