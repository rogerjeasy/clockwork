import type { Entity, Regime } from '@clockwork/shared/rules';
import { localDateOf } from '@clockwork/shared/time';
import { manualObligation } from './obligations/manualObligation';
import type { EvaluateInput } from './obligations/records';
import { recognisedDecisions, ruleObligation } from './obligations/ruleObligation';
import type { ObligationView } from './obligations/view';
import { entityFacts, evaluatePredicate } from './rules/predicate';

export type { EvaluateInput, IncidentRecord } from './obligations/records';

/**
 * A regime that applies to some entities but starts no clocks: not yet in
 * force, or in force with no obligations modelled yet. It is listed so a
 * regime that applies is never silent.
 */
export interface UpcomingRegime {
  readonly regimeId: string;
  readonly name: string;
  readonly shortName: string;
  readonly effectiveFrom: string;
  readonly entityIds: readonly string[];
  readonly reason: 'not_in_force' | 'not_modelled';
  /**
   * Awaiting its rule-making (ADR-41): it starts on a date not yet set, and
   * `effectiveFrom` is the enactment, not a start date.
   */
  readonly pending?: true;
}

/**
 * A regime that owes nothing until its event is stated (an extortion payment,
 * ADR-41), with the entities it has not been stated for: they owe nothing yet,
 * but the event can be recorded for them.
 */
export interface AwaitingEvent {
  readonly regimeId: string;
  readonly entityIds: readonly string[];
}

export interface Evaluation {
  readonly obligations: readonly ObligationView[];
  readonly upcoming: readonly UpcomingRegime[];
  /** Absent where nothing awaits an event, as before ADR-41. */
  readonly awaitingEvent?: readonly AwaitingEvent[];
}

export type Applicability = 'out_of_scope' | 'not_in_force' | 'not_modelled' | 'in_force';

/** Whether a regime applies to an entity for an incident its people became aware of then. */
export function applicability(regime: Regime, entity: Entity, awarenessAt: string): Applicability {
  // An unknown fact keeps a regime in scope (fail closed); only a definite "no" removes it.
  if (evaluatePredicate(regime.applicability, entityFacts(entity)) === false) return 'out_of_scope';
  // Effective dates are calendar dates where the entity is, so a zone east of
  // UTC reaches a new date before UTC does.
  const date = localDateOf(awarenessAt, entity.zone);
  if (regime.effective_to !== null && date > regime.effective_to) return 'out_of_scope';
  if (regime.pending || date < regime.effective_from) return 'not_in_force';
  return regime.obligations.length === 0 ? 'not_modelled' : 'in_force';
}

/** Whether a regime that owes nothing until its event is stated still waits for it here. */
function awaitsEvent(regime: Regime, entity: Entity, input: EvaluateInput): boolean {
  if (!regime.trigger.event_time?.owes_nothing_until_stated) return false;
  return !recognisedDecisions(regime, input.incident.decisions).some((decision) =>
    decision.entityIds.includes(entity.id),
  );
}

/**
 * The obligations of a regime that fall on this entity (`applies_to`, fail
 * closed): the one reading for the clocks, the regulators the profile must
 * name, and the incident's impact.
 */
export function obligationsOf(regime: Regime, entity: Entity): Regime['obligations'] {
  return regime.obligations.filter(
    (obligation) =>
      !obligation.applies_to ||
      evaluatePredicate(obligation.applies_to, entityFacts(entity)) !== false,
  );
}

function addEntity<T extends { readonly entityIds: readonly string[] }>(
  map: Map<string, T>,
  regimeId: string,
  entityId: string,
  fresh: T,
): void {
  const entityIds = [...(map.get(regimeId)?.entityIds ?? []), entityId];
  map.set(regimeId, { ...fresh, entityIds });
}

/**
 * The single, pure entry point of the rule engine (ARCHITECTURE.md §7.5): every
 * obligation an incident has started, with derived state and the derivation of
 * each due time. The resolver and the scheduled tick both call it, so what a
 * user sees and what escalates can never disagree.
 */
export function evaluate(input: EvaluateInput): Evaluation {
  const { profile, regimes, incident } = input;
  const entities = profile.entities.filter(
    (entity) => incident.entityIds?.includes(entity.id) ?? true,
  );
  const obligations: ObligationView[] = [];
  const upcoming = new Map<string, UpcomingRegime>();
  const awaitingEvent = new Map<string, AwaitingEvent>();
  for (const entity of entities) {
    for (const regime of regimes) {
      const status = applicability(regime, entity, incident.awarenessAt);
      if (status === 'out_of_scope') continue;
      if (status === 'in_force') {
        if (awaitsEvent(regime, entity, input)) {
          addEntity(awaitingEvent, regime.id, entity.id, { regimeId: regime.id, entityIds: [] });
          continue;
        }
        for (const obligation of obligationsOf(regime, entity)) {
          obligations.push(ruleObligation({ entity, regime, obligation, input }));
        }
        continue;
      }
      addEntity(upcoming, regime.id, entity.id, {
        regimeId: regime.id,
        name: regime.name,
        shortName: regime.short_name,
        effectiveFrom: regime.effective_from,
        entityIds: [],
        reason: status,
        ...(regime.pending && { pending: true as const }),
      });
    }
  }
  for (const manual of incident.manualObligations) {
    obligations.push(manualObligation(manual, input));
  }
  return {
    obligations,
    upcoming: [...upcoming.values()],
    awaitingEvent: [...awaitingEvent.values()],
  };
}
