import type { IncidentImpact } from '@clockwork/shared/impact';
import {
  isIncidentFactPath,
  predicateFacts,
  type Checklist,
  type Entity,
  type EntityProfile,
  type Regime,
} from '@clockwork/shared/rules';
import { applicability, evaluate, type EvaluateInput } from '../evaluate';
import type { Hasher } from '../evidence/chain';
import type { Counterpart, ObligationView } from '../obligations/view';
import { entityFacts, evaluatePredicate } from '../rules/predicate';
import { assess, type Assessment } from './assess';
import {
  factsHash,
  inputsFor,
  isEntityScoped,
  resolveFacts,
  type EnteredFact,
  type FactKey,
  type ResolvedFact,
} from './facts';
import { ROOT_CAUSE_FACT } from './recurring';

export interface ClassifyInput {
  readonly profile: EntityProfile;
  readonly regimes: readonly Regime[];
  /** Null while nothing is known of the impact; every entity is then assessed (ADR-12). */
  readonly impact: IncidentImpact | null;
  readonly awarenessAt: string;
  readonly resolvedAt: string | null;
  readonly now: string;
  readonly entered: readonly EnteredFact[];
  readonly sha256: Hasher;
}

export interface RegimeClassification {
  readonly regime: Regime;
  /** The regime's checklist; only regimes with one are classified. */
  readonly checklist: Checklist;
  readonly entities: readonly { readonly entity: Entity; readonly assessment: Assessment }[];
}

export interface Classification {
  readonly facts: readonly ResolvedFact[];
  readonly factsHash: string;
  readonly regimes: readonly RegimeClassification[];
}

interface Target {
  readonly regime: Regime;
  readonly checklist: Checklist;
  readonly entities: readonly Entity[];
}

/** The regimes with a checklist that are in force for each affected entity, in regime order. */
function targets(input: ClassifyInput): Target[] {
  const affected = new Set(input.impact?.entities.map((entity) => entity.id) ?? []);
  const entities = input.profile.entities.filter(
    (entity) => input.impact === null || affected.has(entity.id),
  );
  return input.regimes.flatMap((regime) => {
    const { checklist } = regime.trigger;
    if (!checklist) return [];
    const inForce = entities.filter(
      (entity) => applicability(regime, entity, input.awarenessAt) === 'in_force',
    );
    return inForce.length > 0 ? [{ regime, checklist, entities: inForce }] : [];
  });
}

/** The facts each target's applicable tests read: incident facts once, entity facts per entity. */
function neededFacts(list: readonly Target[]): FactKey[] {
  const seen = new Set<string>();
  const needed: FactKey[] = [];
  const ask = (key: FactKey) => {
    const id = `${key.entityId ?? ''}|${key.path}`;
    if (seen.has(id)) return;
    seen.add(id);
    needed.push(key);
  };
  for (const { regime, checklist, entities } of list) {
    for (const entity of entities) {
      for (const test of checklist.tests) {
        if (test.applies_to && evaluatePredicate(test.applies_to, entityFacts(entity)) === false)
          continue;
        for (const path of predicateFacts(test.when)) {
          // Entity facts come from the profile; only incident facts are asked for.
          if (!isIncidentFactPath(path)) continue;
          ask({ path, entityId: isEntityScoped(path) ? entity.id : null });
        }
      }
    }
    // Incidents with the same root cause are assessed together (ADR-54).
    if (regime.trigger.recurring) ask({ path: ROOT_CAUSE_FACT, entityId: null });
  }
  return needed;
}

/**
 * The Classification Assistant's assessment of one incident (PRODUCT.md F2):
 * the facts the applicable checklists read, resolved and hashed, and each
 * regime's checklist applied to each affected entity it applies to. Pure; an
 * assessment, never a decision.
 */
export function classify(input: ClassifyInput): Classification {
  const list = targets(input);
  const facts = resolveFacts({
    awarenessAt: input.awarenessAt,
    resolvedAt: input.resolvedAt,
    now: input.now,
    impact: input.impact,
    profile: input.profile,
    entered: input.entered,
    needed: neededFacts(list),
  });
  return {
    facts,
    factsHash: factsHash(facts, input.awarenessAt, input.sha256),
    regimes: list.map(({ regime, checklist, entities }) => ({
      regime,
      checklist,
      entities: entities.map((entity) => ({
        entity,
        assessment: assess(checklist, inputsFor(entity, facts)),
      })),
    })),
  };
}

export interface HypotheticalDecision {
  readonly regimeId: string;
  readonly outcome: string;
  readonly entityIds: readonly string[];
  readonly decidedAt: string;
}

export interface ClockStart {
  readonly obligationKey: string;
  /** The legal entity whose clock this is, so a dialog can show only the ticked ones. */
  readonly entityId: string;
  readonly label: string;
  readonly counterpart: string;
  /**
   * For a regime that counts from a time the decision states (ADR-42), the
   * latest the deadline can be, as if the event happened now.
   */
  readonly dueAt: string;
  /** The clock runs from the time stated, not the decision: its length, where it is in hours. */
  readonly stated?: { readonly hours: number | null };
}

/** The decision clock of a regime that counts from a stated time, as the preview names it. */
function statedClock(regime: Regime, obligation: ObligationView): ClockStart['stated'] {
  const clock = regime.trigger.event_time
    ? obligation.clocks.find((candidate) => candidate.anchor.event === 'decision')
    : undefined;
  if (!clock) return undefined;
  return { hours: clock.duration.unit === 'hours' ? clock.duration.amount : null };
}

function counterpartName(counterpart: Counterpart): string {
  return counterpart.kind === 'missing_regulator' ? counterpart.regulator : counterpart.name;
}

/**
 * The clocks a decision would start, with their due times, from the same
 * engine that will run them (F2 D11): the confirm dialog states them before
 * anyone confirms.
 */
export function previewDecision(
  input: EvaluateInput,
  decision: HypotheticalDecision,
): ClockStart[] {
  const regime = input.regimes.find((candidate) => candidate.id === decision.regimeId);
  if (!regime) return [];
  const { obligations } = evaluate({
    ...input,
    incident: {
      ...input.incident,
      decisions: [
        ...input.incident.decisions,
        { id: 'preview', kind: regime.trigger.decision_kind, decidedBy: 'preview', ...decision },
      ],
    },
  });
  return obligations.flatMap((obligation) => {
    const stated = statedClock(regime, obligation);
    return obligation.regime.id === decision.regimeId &&
      obligation.entityId !== null &&
      decision.entityIds.includes(obligation.entityId) &&
      obligation.decision?.id === 'preview' &&
      obligation.state !== 'not_required' &&
      obligation.startedAt !== null &&
      obligation.dueAt !== null
      ? [
          {
            obligationKey: obligation.key,
            entityId: obligation.entityId,
            label: obligation.label,
            counterpart: counterpartName(obligation.counterpart),
            dueAt: obligation.dueAt,
            ...(stated && { stated }),
          },
        ]
      : [];
  });
}
