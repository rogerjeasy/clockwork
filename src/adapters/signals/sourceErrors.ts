import type { SignalSource } from '@clockwork/shared';
import { AppError, PermissionError } from '../../platform/errors';
import type { SourceRead } from '../../ports/awarenessSignals';

// What the review dialog says about a source it could not read. These are
// safe to show: they name the gap, never an upstream body.
export const SOURCE_REASONS = {
  permission: 'You cannot read this source, or Clockwork was not granted access to it.',
  unreachable: 'The source did not answer. Try again in a minute.',
  notConnected: 'Not connected on this site.',
  noSite: 'The site could not be identified for this source.',
  timedOut: 'The source took too long to answer.',
} as const;

/** Every source as unavailable, with the reason an error gives. */
export function unavailable(
  sources: readonly SignalSource[],
  error: unknown,
): readonly SourceRead[] {
  const reason =
    error instanceof PermissionError
      ? SOURCE_REASONS.permission
      : error instanceof AppError && error.code === 'NOT_FOUND'
        ? SOURCE_REASONS.notConnected
        : SOURCE_REASONS.unreachable;
  return sources.map((source) => ({ source, status: 'unavailable', reason }));
}
