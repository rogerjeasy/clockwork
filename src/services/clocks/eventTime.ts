import { SUBMISSION_SKEW_MS } from '@clockwork/shared/clock';
import type { Regime } from '@clockwork/shared/rules';
import { fromEpochMs, toEpochMs } from '@clockwork/shared/time';
import { ValidationError } from '../../platform/errors';

/**
 * The event time a decision states, checked the way a submission time is
 * (ADR-22, ADR-42): only a regime whose trigger asks for one takes it, only
 * with an outcome that starts its clocks, never after the server's clock (a
 * device a little ahead is skew, recorded as the server's time) and never
 * before the incident became known. Undefined when the decision states none.
 */
export function statedEventTime(
  regime: Regime,
  input: { readonly outcome: string; readonly occurredAt?: string | undefined },
  bounds: { readonly now: string; readonly awarenessAt: string },
): string | undefined {
  const asked = regime.trigger.event_time;
  const notifiable =
    regime.trigger.outcomes.find((outcome) => outcome.id === input.outcome)?.notifiable === true;
  if (input.occurredAt === undefined) {
    if (asked && notifiable) {
      throw new ValidationError(
        `${regime.short_name} counts from a time you state: ${asked.label}.`,
      );
    }
    return undefined;
  }
  if (!asked || !notifiable) {
    throw new ValidationError(
      `This decision takes no event time: ${regime.short_name} does not count from one for this outcome.`,
    );
  }
  const stated = toEpochMs(input.occurredAt);
  const now = toEpochMs(bounds.now);
  if (stated > now + SUBMISSION_SKEW_MS) {
    throw new ValidationError('This time cannot be in the future. Check the date and time.');
  }
  if (stated < toEpochMs(bounds.awarenessAt)) {
    throw new ValidationError(
      'This time is before the incident became known. Check the date and time.',
    );
  }
  return fromEpochMs(Math.min(stated, now));
}
