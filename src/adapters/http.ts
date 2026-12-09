import { errorFields, type LogFields, type Logger } from '../platform/logger';
import {
  AppError,
  NotFoundError,
  PermissionError,
  RateLimited,
  UpstreamUnavailable,
} from '../platform/errors';

/** The part of a fetch Response that adapters rely on; Forge's product responses match it. */
export interface ResponseLike {
  readonly status: number;
  readonly ok: boolean;
  readonly headers: { get(name: string): string | null };
  json(): Promise<unknown>;
}

export interface RetryOptions {
  readonly logger: Logger;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly random?: () => number;
  readonly maxAttempts?: number;
  readonly baseDelayMs?: number;
  /** Upper bound for any single wait; UI-initiated calls must answer well inside Forge's timeout. */
  readonly maxDelayMs?: number;
  /**
   * False for a write that has no idempotency key, such as posting a comment:
   * only 429 is retried, because Jira answers it without running the request;
   * after a 5xx or a network failure the write may have landed.
   */
  readonly idempotent?: boolean;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function isRetryable(status: number, idempotent: boolean): boolean {
  return status === 429 || (idempotent && status >= 500);
}

function delayFor(
  attempt: number,
  response: ResponseLike | undefined,
  opts: Required<Omit<RetryOptions, 'logger' | 'idempotent'>>,
): number {
  const retryAfter = Number(response?.headers.get('retry-after'));
  const backoff = opts.baseDelayMs * 2 ** (attempt - 1) * (0.5 + opts.random() * 0.5);
  return Math.min(
    Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : backoff,
    opts.maxDelayMs,
  );
}

/**
 * Sends a request, retrying 429 and, for idempotent requests (GET, or a write
 * carrying an idempotency key), 5xx and network failures, with exponential
 * backoff and jitter (honouring Retry-After). Returns the last response; callers
 * decide what a non-2xx status means with `ensureOk`.
 */
export async function requestWithRetry(
  send: () => Promise<ResponseLike>,
  options: RetryOptions,
): Promise<ResponseLike> {
  const opts = {
    sleep: wait,
    random: Math.random,
    maxAttempts: 3,
    baseDelayMs: 250,
    maxDelayMs: 2000,
    idempotent: true,
    ...options,
  };
  for (let attempt = 1; ; attempt++) {
    let response: ResponseLike | undefined;
    let failure: LogFields | undefined;
    try {
      response = await send();
      if (!isRetryable(response.status, opts.idempotent) || attempt === opts.maxAttempts) {
        return response;
      }
    } catch (error) {
      // An error the app raised on purpose (missing consent) will not go away on a retry.
      if (error instanceof AppError) throw error;
      if (!opts.idempotent || attempt === opts.maxAttempts) {
        throw new UpstreamUnavailable(undefined, { cause: error });
      }
      failure = errorFields(error);
    }
    opts.logger.warn('upstream.retry', {
      attempt,
      ...(response && { status: response.status }),
      ...failure,
    });
    await opts.sleep(delayFor(attempt, response, opts));
  }
}

/** Reads a JSON body; a body that is not JSON (e.g. a gateway's HTML error page) means the upstream is unavailable. */
export async function readJson(response: ResponseLike): Promise<unknown> {
  try {
    return await response.json();
  } catch (error) {
    throw new UpstreamUnavailable(undefined, { cause: error });
  }
}

/** Maps a non-2xx response to the application error a user should see. */
export function ensureOk(response: ResponseLike): void {
  if (response.ok) return;
  const { status } = response;
  if (status === 401 || status === 403) throw new PermissionError();
  if (status === 404) throw new NotFoundError();
  if (status === 429) throw new RateLimited();
  throw new UpstreamUnavailable(undefined, { retryable: status >= 500, status });
}
