import type { Verdict } from './assess';
import type { Classification } from './classification';
import type { FactSource, FactValue } from './facts';

/** A fact as a decision's basis keeps it: everything the facts hash covers. */
export interface BasisFact {
  /** Plain text, so a fact renamed later never makes the record unreadable. */
  readonly path: string;
  readonly entityId: string | null;
  readonly value: FactValue | null;
  readonly bound: 'exact' | 'at_least';
  readonly source: FactSource;
}

/**
 * What a decision rested on (F2 D10, ADR-27): every fact as reviewed, with
 * its source, the awareness instant the duration counts from, the hash, the
 * rule version and the checklist's assessment. The hash can be recomputed
 * from the record alone (`factsHash(facts, awarenessAt)`).
 */
export interface DecisionBasis {
  readonly factsHash: string;
  readonly awarenessAt: string;
  readonly regimeVersion: string;
  /** True when the decider confirmed against this hash; false when they never saw it. */
  readonly reviewed: boolean;
  readonly facts: readonly BasisFact[];
  readonly assessments: readonly {
    readonly entityId: string;
    readonly verdict: Verdict;
    readonly suggestedOutcome: string | null;
  }[];
}

/** The basis of a decision on a regime for some entities; null when the regime has no checklist. */
export function decisionBasis(
  classification: Classification,
  awarenessAt: string,
  regimeId: string,
  entityIds: readonly string[],
): DecisionBasis | null {
  const regime = classification.regimes.find((candidate) => candidate.regime.id === regimeId);
  if (!regime) return null;
  return {
    factsHash: classification.factsHash,
    awarenessAt,
    regimeVersion: regime.regime.version,
    reviewed: false,
    // All of them: the hash covers every fact reviewed, not only this regime's.
    facts: classification.facts.map(({ path, entityId, value, bound, source }) => ({
      path,
      entityId,
      value,
      bound,
      source,
    })),
    assessments: regime.entities
      .filter(({ entity }) => entityIds.includes(entity.id))
      .map(({ entity, assessment }) => ({
        entityId: entity.id,
        verdict: assessment.verdict,
        suggestedOutcome: assessment.suggestedOutcome,
      })),
  };
}
