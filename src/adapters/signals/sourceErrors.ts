import type { SignalSource, SignalSourceCause } from '@clockwork/shared';
import {
  AppError,
  ConsentRequired,
  PermissionError,
  UpstreamUnavailable,
} from '../../platform/errors';
import type { SourceRead } from '../../ports/awarenessSignals';

// What the review dialog says about a source it could not read. These are
// safe to show: they name the gap, never an upstream body.
export const SOURCE_REASONS = {
  permission: 'You cannot read this source, or Clockwork was not granted access to it.',
  consent: 'You have not yet allowed Clockwork to read this source as you.',
  unreachable: 'The source did not answer. Try again in a minute.',
  notConnected: 'Not connected on this site.',
  noSite: 'The site could not be identified for this source.',
  timedOut: 'The source took too long to answer.',
} as const;

/**
 * Whether a source is simply not on this site, or failed. On a fresh site most
 * sources have nothing to give: no access granted, the product not connected,
 * the feature off (401, 403, 404, or another 4xx the source refuses for good).
 * That is no fault, and the panel says so neutrally. An outage, a rate limit
 * or an answer Clockwork could not read is one, worth trying again.
 */
function causeOf(error: unknown): { reason: string; cause: SignalSourceCause } {
  if (error instanceof PermissionError) {
    return { reason: SOURCE_REASONS.permission, cause: 'not_on_site' };
  }
  if (error instanceof ConsentRequired) {
    return { reason: SOURCE_REASONS.consent, cause: 'not_on_site' };
  }
  const refused =
    (error instanceof AppError && error.code === 'NOT_FOUND') ||
    (error instanceof UpstreamUnavailable &&
      error.status !== undefined &&
      error.status >= 400 &&
      error.status < 500);
  return refused
    ? { reason: SOURCE_REASONS.notConnected, cause: 'not_on_site' }
    : { reason: SOURCE_REASONS.unreachable, cause: 'failed' };
}

/** Every source as unavailable, with the reason and cause an error gives. */
export function unavailable(
  sources: readonly SignalSource[],
  error: unknown,
): readonly SourceRead[] {
  const { reason, cause } = causeOf(error);
  return sources.map((source) => ({ source, status: 'unavailable', reason, cause }));
}
