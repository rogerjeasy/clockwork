import type { DecisionKind } from '@clockwork/shared/rules';
import { toEpochMs } from '@clockwork/shared/time';
import type { DecisionBasis } from '../classify/basis';

/** A recorded human decision (a Decision Record): the legal anchor for most clocks. */
export interface Decision {
  readonly id: string;
  readonly regimeId: string;
  /** Legal entities the decision applies to (ADR-12). */
  readonly entityIds: readonly string[];
  readonly kind: DecisionKind;
  readonly outcome: string;
  readonly decidedAt: string;
  /**
   * When the event the decision records happened, as the person states it,
   * for a regime whose trigger asks for one (a ransomware payment, ADR-42).
   * The earliest such time on the incident is then the legal anchor instead
   * of `decidedAt`.
   */
  readonly occurredAt?: string | undefined;
  readonly decidedBy: string;
  /** The facts and checklist assessment it rested on (F2 D10); absent before F2. */
  readonly basis?: DecisionBasis | undefined;
}

/** What the decisions so far mean for one obligation of one entity. */
export type DecisionResolution =
  | { readonly status: 'undecided' }
  | { readonly status: 'not_required'; readonly decision: Decision }
  | {
      readonly status: 'required';
      /** The latest decision, which made the obligation required. */
      readonly decision: Decision;
      readonly anchorAt: string;
      /** The stated event time the anchor is, when the decisions state one (ADR-42). */
      readonly statedAt?: string;
    };

/**
 * Resolves the latest decision for a regime and entity against the outcomes that
 * make an obligation required. A clock anchors on the first decision of the
 * current unbroken run of qualifying outcomes, so re-confirming "major" never
 * moves a deadline later, while a reclassification after a downgrade starts anew.
 * Where decisions state when the event happened, the earliest stated time of
 * any qualifying decision is the anchor instead.
 */
export function resolveDecision(
  decisions: readonly Decision[],
  regimeId: string,
  entityId: string,
  requiredOutcomes: readonly string[],
): DecisionResolution {
  const relevant = decisions
    .filter((decision) => decision.regimeId === regimeId && decision.entityIds.includes(entityId))
    .toSorted((a, b) => toEpochMs(a.decidedAt) - toEpochMs(b.decidedAt));
  const latest = relevant.at(-1);
  if (!latest) return { status: 'undecided' };
  if (!requiredOutcomes.includes(latest.outcome))
    return { status: 'not_required', decision: latest };
  // A stated event, such as a ransomware payment, cannot un-happen: the earliest
  // time any decision on the incident states for it is the anchor, across
  // retractions, and a later statement never moves the deadline later (ADR-42).
  const stated = relevant
    .flatMap((decision) =>
      requiredOutcomes.includes(decision.outcome) && decision.occurredAt !== undefined
        ? [decision.occurredAt]
        : [],
    )
    .toSorted((a, b) => toEpochMs(a) - toEpochMs(b))[0];
  if (stated !== undefined) {
    return { status: 'required', decision: latest, anchorAt: stated, statedAt: stated };
  }
  let first = latest;
  for (const decision of relevant.toReversed()) {
    if (!requiredOutcomes.includes(decision.outcome)) break;
    first = decision;
  }
  return { status: 'required', decision: latest, anchorAt: first.occurredAt ?? first.decidedAt };
}
