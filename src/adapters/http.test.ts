import { describe, expect, it, vi } from 'vitest';
import {
  ConsentRequired,
  NotFoundError,
  PermissionError,
  RateLimited,
  UpstreamUnavailable,
} from '../platform/errors';
import { ensureOk, requestWithRetry, type ResponseLike } from './http';

function response(status: number, headers: Record<string, string> = {}): ResponseLike {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (n) => headers[n.toLowerCase()] ?? null },
    json: () => Promise.resolve({}),
  };
}

function options() {
  return {
    sleep: vi.fn(() => Promise.resolve()),
    random: () => 0.5,
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  };
}

describe('requestWithRetry', () => {
  it('returns the first successful response without waiting', async () => {
    const opts = options();
    const send = vi.fn(() => Promise.resolve(response(200)));
    await expect(requestWithRetry(send, opts)).resolves.toMatchObject({ status: 200 });
    expect(send).toHaveBeenCalledTimes(1);
    expect(opts.sleep).not.toHaveBeenCalled();
  });

  it('retries 5xx with exponential backoff and jitter, then gives up after three attempts', async () => {
    const opts = options();
    const send = vi.fn(() => Promise.resolve(response(503)));
    await expect(requestWithRetry(send, opts)).resolves.toMatchObject({ status: 503 });
    expect(send).toHaveBeenCalledTimes(3);
    expect(opts.sleep.mock.calls).toEqual([[187.5], [375]]);
  });

  it('honours Retry-After on 429, capped so a UI call cannot hang', async () => {
    const opts = options();
    const send = vi
      .fn<() => Promise<ResponseLike>>()
      .mockResolvedValueOnce(response(429, { 'retry-after': '1' }))
      .mockResolvedValueOnce(response(429, { 'retry-after': '120' }))
      .mockResolvedValueOnce(response(200));
    await expect(requestWithRetry(send, opts)).resolves.toMatchObject({ status: 200 });
    expect(opts.sleep.mock.calls).toEqual([[1000], [2000]]);
  });

  it('does not retry client errors', async () => {
    const opts = options();
    const send = vi.fn(() => Promise.resolve(response(404)));
    await requestWithRetry(send, opts);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('retries network failures and raises UpstreamUnavailable when they persist', async () => {
    const opts = options();
    const send = vi.fn(() => Promise.reject(new Error('socket hang up')));
    await expect(requestWithRetry(send, opts)).rejects.toBeInstanceOf(UpstreamUnavailable);
    expect(send).toHaveBeenCalledTimes(3);
  });

  it('logs which network failure it retries, by name only, never its message', async () => {
    const opts = options();
    const send = vi.fn(() => Promise.reject(new TypeError('fetch failed for /secret')));
    await expect(requestWithRetry(send, opts)).rejects.toBeInstanceOf(UpstreamUnavailable);
    expect(opts.logger.warn).toHaveBeenCalledWith(
      'upstream.retry',
      expect.objectContaining({ attempt: 1, errorName: 'TypeError' }),
    );
  });

  it('passes an error the app raised on purpose straight through', async () => {
    const opts = options();
    const send = vi.fn(() => Promise.reject(new ConsentRequired()));
    await expect(requestWithRetry(send, opts)).rejects.toBeInstanceOf(ConsentRequired);
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe('requestWithRetry for a write without an idempotency key', () => {
  it('retries only 429, which Jira answers without running the request', async () => {
    const opts = { ...options(), idempotent: false };
    const send = vi
      .fn<() => Promise<ResponseLike>>()
      .mockResolvedValueOnce(response(429))
      .mockResolvedValueOnce(response(503));
    await expect(requestWithRetry(send, opts)).resolves.toMatchObject({ status: 503 });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('does not resend after a network failure, since the write may have landed', async () => {
    const send = vi.fn(() => Promise.reject(new Error('socket hang up')));
    await expect(
      requestWithRetry(send, { ...options(), idempotent: false }),
    ).rejects.toBeInstanceOf(UpstreamUnavailable);
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe('requestWithRetry defaults', () => {
  it('waits on a real timer between attempts when no sleep is injected', async () => {
    vi.useFakeTimers();
    try {
      const send = vi
        .fn<() => Promise<ResponseLike>>()
        .mockResolvedValueOnce(response(500))
        .mockResolvedValueOnce(response(200));
      const pending = requestWithRetry(send, { logger: options().logger, baseDelayMs: 100 });
      await vi.runAllTimersAsync();
      await expect(pending).resolves.toMatchObject({ status: 200 });
      expect(send).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('ensureOk', () => {
  it.each([
    [401, PermissionError],
    [403, PermissionError],
    [404, NotFoundError],
    [429, RateLimited],
    [500, UpstreamUnavailable],
    [400, UpstreamUnavailable],
  ])('maps HTTP %i to the matching application error', (status, ErrorType) => {
    expect(() => {
      ensureOk(response(status));
    }).toThrow(ErrorType);
  });

  it('does not invite a retry for errors that will not go away', () => {
    expect(() => {
      ensureOk(response(400));
    }).toThrow(
      expect.objectContaining({
        retryable: false,
        status: 400,
        message: expect.not.stringContaining('Try again'),
      }),
    );
  });

  it('accepts 2xx', () => {
    expect(() => {
      ensureOk(response(204));
    }).not.toThrow();
  });
});
