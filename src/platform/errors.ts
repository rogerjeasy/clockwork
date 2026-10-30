import type { ErrorCode } from '@clockwork/shared';

/**
 * Base for every error the app raises on purpose. Subclasses exist only for codes
 * something throws today; the full code list lives in @clockwork/shared. `message` is shown to users,
 * so it must never contain upstream bodies, SQL or incident content.
 */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly retryable: boolean,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  constructor(message = 'The request was not valid.', options?: { cause?: unknown }) {
    super('VALIDATION', message, false, options);
  }
}

export class UnauthenticatedError extends AppError {
  constructor() {
    super('UNAUTHENTICATED', 'Sign in to Jira to use Clockwork.', false);
  }
}

export class PermissionError extends AppError {
  constructor(message = 'You do not have permission to do this.', options?: { cause?: unknown }) {
    super('PERMISSION', message, false, options);
  }
}

export class NotFoundError extends AppError {
  constructor(
    message = 'This item does not exist or you cannot see it.',
    options?: { cause?: unknown },
  ) {
    super('NOT_FOUND', message, false, options);
  }
}

export class UpstreamUnavailable extends AppError {
  constructor(
    message = 'Jira did not respond as expected. Try again in a moment.',
    options?: { cause?: unknown; retryable?: boolean },
  ) {
    super('UPSTREAM_UNAVAILABLE', message, options?.retryable ?? true, options);
  }
}

export class RateLimited extends AppError {
  constructor(
    message = 'Jira is busy right now. Try again in a moment.',
    options?: { cause?: unknown },
  ) {
    super('RATE_LIMITED', message, true, options);
  }
}
