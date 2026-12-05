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

/**
 * A Rovo or MCP client may not act as the user yet: Forge refused its asUser()
 * call until the user grants consent (Forge MCP known issue).
 */
export class ConsentRequired extends AppError {
  constructor(options?: { cause?: unknown }) {
    super(
      'CONSENT_REQUIRED',
      'Clockwork cannot read Jira as you from this client yet, because your consent is missing. Disconnect and reconnect the client to Clockwork, approve the consent screen, then check that Clockwork is listed under Connected apps in your Atlassian account settings. Clockwork never answers as itself instead.',
      false,
      options,
    );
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

const UPSTREAM_MESSAGE = {
  retryable: 'Jira did not respond as expected. Try again in a moment.',
  final:
    'Jira returned a response Clockwork could not use. If this keeps happening, contact your Jira admin.',
} as const;

export class UpstreamUnavailable extends AppError {
  /** The HTTP status Jira answered with, for the logs; absent when the body was the problem. */
  readonly status: number | undefined;
  /** A driver's error code, such as Forge SQL's `SQL_EXECUTION_ERROR`, for the logs. */
  readonly upstreamCode: string | undefined;

  constructor(
    message?: string,
    options?: { cause?: unknown; retryable?: boolean; status?: number; upstreamCode?: string },
  ) {
    const retryable = options?.retryable ?? true;
    // Only invite a retry when one can help; the UI hides Retry for non-retryable errors.
    super(
      'UPSTREAM_UNAVAILABLE',
      message ?? UPSTREAM_MESSAGE[retryable ? 'retryable' : 'final'],
      retryable,
      options,
    );
    this.status = options?.status;
    this.upstreamCode = options?.upstreamCode;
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

/** An action the regime rules do not allow, such as pausing a clock that is not pausable. */
export class RuleError extends AppError {
  constructor(message: string, options?: { cause?: unknown }) {
    super('RULE', message, false, options);
  }
}

/** Clockwork is not set up for this yet, such as an installation with no entity profile. */
export class ConfigError extends AppError {
  constructor(message: string, options?: { cause?: unknown }) {
    super('CONFIG', message, false, options);
  }
}

/** Stored evidence could not be read back as written: never shown as if it were fine. */
export class IntegrityError extends AppError {
  constructor(options?: { cause?: unknown }) {
    super(
      'INTEGRITY',
      'Clockwork could not read this incident’s evidence log. Nothing was changed; contact your Jira admin.',
      false,
      options,
    );
  }
}
