import type { Entity, Regime, RegimeObligation } from '@clockwork/shared/rules';
import { toEpochMs } from '@clockwork/shared/time';
import { entityFacts, evaluatePredicate } from '../rules/predicate';
import { closedDayRelief } from '../time/due';
import {
  citationOf,
  computeClocks,
  governingClock,
  type ClockView,
  type GoverningClock,
} from './clocks';
import { resolveDecision, type Decision, type DecisionResolution } from './decisions';
import { obligationKey, type EvaluateInput } from './records';
import {
  adjustDue,
  deriveState,
  type Adjustments,
  type Counterpart,
  type EscalationWindow,
  type ObligationView,
  type RegimeRef,
} from './view';

const NO_ADJUSTMENTS: Adjustments = { extension: null, pausedMs: 0, activePause: null };

export interface RuleContext {
  readonly entity: Entity;
  readonly regime: Regime;
  readonly obligation: RegimeObligation;
  readonly input: EvaluateInput;
}

/**
 * Decisions that the regime defines. A decision of another kind, or with an
 * outcome the regime does not know (a typo, a renamed outcome), is ignored so
 * the obligation stays undecided and its running clocks stay visible: an
 * unrecognised decision must never make a deadline disappear.
 */
function recognisedDecisions(regime: Regime, decisions: readonly Decision[]): Decision[] {
  const outcomes = new Set(regime.trigger.outcomes.map((outcome) => outcome.id));
  return decisions.filter(
    (decision) =>
      decision.regimeId === regime.id &&
      decision.kind === regime.trigger.decision_kind &&
      outcomes.has(decision.outcome),
  );
}

function resolve({ entity, regime, obligation, input }: RuleContext): DecisionResolution {
  const required =
    obligation.when ??
    regime.trigger.outcomes.filter((outcome) => outcome.notifiable).map((outcome) => outcome.id);
  const decisions = recognisedDecisions(regime, input.incident.decisions);
  return resolveDecision(decisions, regime.id, entity.id, required);
}

function counterpartOf(counterpart: RegimeObligation['counterpart'], entity: Entity): Counterpart {
  if ('party' in counterpart) return { kind: 'party', name: counterpart.party };
  const regulator = entity.regulators[counterpart.regulator];
  if (!regulator) return { kind: 'missing_regulator', regulator: counterpart.regulator };
  return {
    kind: 'regulator',
    name: regulator.name,
    shortName: regulator.shortName,
    zone: regulator.zone,
  };
}

/**
 * When the obligation of `kind` was submitted. With several submissions (an
 * updated DORA intermediate report) the earliest anchors the dependant, which
 * gives the earlier, conservative deadline.
 */
function submissionAt(ctx: RuleContext, kind: string): string | null {
  const key = obligationKey(ctx.entity.id, ctx.regime.id, kind);
  const times = ctx.input.incident.submissions
    .filter((submission) => submission.obligationKey === key)
    .map((submission) => submission.submittedAt)
    .toSorted((a, b) => toEpochMs(a) - toEpochMs(b));
  return times[0] ?? null;
}

function dependencyOf(clocks: readonly ClockView[]): string | null {
  for (const clock of clocks) {
    if (clock.status === 'awaiting_anchor' && clock.anchor.event === 'submission') {
      return clock.anchor.of;
    }
  }
  return null;
}

/** Closed-day relief, unless the entity is excluded or an extension already replaced the deadline. */
function reliefOf(
  ctx: RuleContext,
  dueAt: string | null,
  adjustments: Adjustments,
): ObligationView['relief'] {
  const relief = ctx.obligation.closed_day_relief;
  if (!relief || dueAt === null || adjustments.extension) return null;
  // An unknown exclusion fact counts as excluded: relief is only ever granted when certain.
  if (relief.unless && evaluatePredicate(relief.unless, entityFacts(ctx.entity)) !== false) {
    return null;
  }
  const result = closedDayRelief({
    dueAt,
    zone: ctx.entity.zone,
    calendar: ctx.entity.calendar,
    until: relief.until,
    closures: ctx.input.profile.closures,
  });
  return result && { ...result, citation: citationOf(relief.citation, ctx.regime.citations) };
}

interface Timed {
  readonly governing: GoverningClock | undefined;
  readonly window: EscalationWindow | null;
  readonly adjustments: Adjustments;
}

function timed(clocks: readonly ClockView[], key: string, ctx: RuleContext): Timed {
  const governing = governingClock(clocks);
  if (!governing) return { governing, window: null, adjustments: NO_ADJUSTMENTS };
  const { dueAt, adjustments } = adjustDue(governing.dueAt, {
    key,
    pausable: governing.pausable,
    ...ctx.input.incident,
  });
  return {
    governing,
    window: { clockId: governing.id, startedAt: governing.anchor.at, dueAt },
    adjustments,
  };
}

function regimeRef(regime: Regime): RegimeRef {
  return {
    id: regime.id,
    version: regime.version,
    name: regime.name,
    shortName: regime.short_name,
  };
}

/** The view of one rule-defined obligation of one entity. */
export function ruleObligation(ctx: RuleContext): ObligationView {
  const { entity, regime, obligation, input } = ctx;
  const { incident, now } = input;
  const key = obligationKey(entity.id, regime.id, obligation.kind);
  const resolution = resolve(ctx);
  const counterpart = counterpartOf(obligation.counterpart, entity);
  const clocks = computeClocks({
    obligation,
    citations: regime.citations,
    awarenessAt: incident.awarenessAt,
    decision:
      resolution.status === 'required'
        ? { anchorAt: resolution.anchorAt, id: resolution.decision.id }
        : null,
    submissionAt: (kind) => submissionAt(ctx, kind),
    zone: counterpart.kind === 'regulator' ? counterpart.zone : entity.zone,
    closures: input.profile.closures,
    now,
  });
  const { governing, window, adjustments } = timed(clocks, key, ctx);
  const dueAt = window?.dueAt ?? null;
  const mode = obligation.clocks.every((clock) => clock.mode === 'soft') ? 'soft' : 'hard';
  const derived = deriveState({
    submitted: incident.submissions.some((submission) => submission.obligationKey === key),
    notRequired: resolution.status === 'not_required',
    awaitingDecision: resolution.status === 'undecided',
    activePause: adjustments.activePause,
    window,
    mode,
    thresholds: regime.escalation_thresholds,
    now,
  });
  return {
    key,
    entityId: entity.id,
    regime: regimeRef(regime),
    kind: obligation.kind,
    label: obligation.label,
    counterpart,
    ownerRole: obligation.owner_role,
    ownerAccount: null,
    approvals: obligation.approvals,
    decisionKind: regime.trigger.decision_kind,
    awaitingDecision: resolution.status === 'undecided',
    decision: resolution.status === 'undecided' ? null : resolution.decision,
    state: derived.state,
    timing: derived.timing,
    startedAt: window?.startedAt ?? null,
    dueAt,
    mode,
    pausable: governing?.pausable ?? false,
    dependsOn: governing ? null : dependencyOf(clocks),
    clocks,
    source: { kind: 'rule' },
    adjustments,
    relief: reliefOf(ctx, dueAt, adjustments),
    escalation: { thresholds: regime.escalation_thresholds, crossed: derived.crossed, window },
  };
}
