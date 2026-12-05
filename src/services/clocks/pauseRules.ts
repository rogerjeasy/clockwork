import type { InputOf } from '@clockwork/shared';
import { toEpochMs } from '@clockwork/shared/time';
import type { RecordChange } from '../../domain/evidence/changes';
import type { Pause } from '../../domain/obligations/records';
import type { ObligationView } from '../../domain/obligations/view';
import { RuleError, ValidationError } from '../../platform/errors';
import type { Context } from './clockService';
import { ACTIVE, requireCapability, runningObligation, STALE } from './rules';

// Pausing and resuming a clock. A law-enforcement delay (45 CFR 164.412,
// ADR-41) rests on an oral statement, which ends by itself after the rule's
// limit unless a written one replaces it, or on a written one for the period
// it states; it delays every notice of the breach, so all of them can be
// paused and resumed together, each still possible alone.

type PauseInput = InputOf<'v1.clocks.pause'>;

/** Whether this pause may start over the one in effect: only a written statement replaces an oral one. */
function replaces(obligation: ObligationView, input: PauseInput): boolean {
  const active = obligation.adjustments.activePause;
  return active === null || (active.statement === 'oral' && input.statement === 'written');
}

function checkStatement(context: Context, input: PauseInput): void {
  if (input.statement === 'written') {
    if (input.until === undefined) {
      throw new ValidationError('Enter when the period the written statement gives ends.');
    }
    if (toEpochMs(input.until) <= toEpochMs(context.now)) {
      throw new ValidationError('The period the written statement gives has already ended.');
    }
  } else if (input.until !== undefined) {
    throw new ValidationError('Only a written statement sets an end date.');
  }
}

/** The regime's other notices for the same entity that this pause can act on too. */
function companions(context: Context, named: ObligationView, input: PauseInput): ObligationView[] {
  return context.evaluation.obligations.filter(
    (o) =>
      o.key !== named.key &&
      o.regime.id === named.regime.id &&
      o.entityId === named.entityId &&
      o.pausable &&
      !o.awaitingDecision &&
      o.dueAt !== null &&
      ACTIVE.has(o.state) &&
      o.missedBeforeDowngrade === null &&
      o.timing !== 'overdue' &&
      replaces(o, input),
  );
}

export function pauseChange(context: Context, input: PauseInput, id: string): RecordChange {
  requireCapability(context, 'clock.pauseExtend');
  const obligation = runningObligation(context, input.obligationKey);
  if (!obligation.pausable) {
    throw new RuleError(
      'This clock cannot be paused: its rule allows no pause. Record an extension instead.',
    );
  }
  if (!replaces(obligation, input)) throw new ValidationError('This clock is already paused.');
  if (obligation.timing === 'overdue') throw new RuleError('An overdue deadline cannot be paused.');
  if (obligation.dueAt !== input.expectedDueAt) throw new ValidationError(STALE);
  checkStatement(context, input);
  const pauseOf = (obligationKey: string, pauseId: string): Pause => ({
    id: pauseId,
    obligationKey,
    pausedAt: context.now,
    resumedAt: null,
    reason: input.reason,
    ...(input.statement && { statement: input.statement }),
    ...(input.until !== undefined && { until: input.until }),
  });
  const also = input.together
    ? companions(context, obligation, input).map((o, index) =>
        pauseOf(o.key, `${id}-${String(index + 1)}`),
      )
    : [];
  return {
    kind: 'pause',
    pause: pauseOf(obligation.key, id),
    ...(also.length > 0 && { also }),
  };
}

export function resumeChange(context: Context, input: InputOf<'v1.clocks.resume'>): RecordChange {
  requireCapability(context, 'clock.pauseExtend');
  const named = runningObligation(context, input.obligationKey);
  const active = named.adjustments.activePause;
  if (!active) throw new ValidationError('This clock is not paused.');
  const also = input.together
    ? context.evaluation.obligations.flatMap((o) =>
        o.key !== named.key &&
        o.regime.id === named.regime.id &&
        o.entityId === named.entityId &&
        o.adjustments.activePause
          ? [{ pauseId: o.adjustments.activePause.id, obligationKey: o.key }]
          : [],
      )
    : [];
  return {
    kind: 'resume',
    pauseId: active.id,
    obligationKey: input.obligationKey,
    resumedAt: context.now,
    ...(also.length > 0 && { also }),
  };
}
