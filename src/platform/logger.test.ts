import { describe, expect, it, vi } from 'vitest';
import { PermissionError, UpstreamUnavailable } from './errors';
import { createLogger, errorFields } from './logger';

function fakeSink() {
  return { log: vi.fn(), warn: vi.fn(), error: vi.fn() };
}

describe('createLogger', () => {
  it('writes one JSON line per event to the sink matching its level', () => {
    const sink = fakeSink();
    const logger = createLogger(sink);
    logger.info('handler.completed', { requestId: 'r1', durationMs: 12 });
    logger.warn('upstream.retry', { attempt: 2 });
    logger.error('handler.failed', { errorCode: 'INTERNAL' });

    expect(JSON.parse(String(sink.log.mock.calls[0]?.[0]))).toEqual({
      level: 'info',
      event: 'handler.completed',
      requestId: 'r1',
      durationMs: 12,
    });
    expect(JSON.parse(String(sink.warn.mock.calls[0]?.[0]))).toMatchObject({
      level: 'warn',
      attempt: 2,
    });
    expect(JSON.parse(String(sink.error.mock.calls[0]?.[0]))).toMatchObject({
      level: 'error',
      errorCode: 'INTERNAL',
    });
  });

  it('drops any field that is not on the allow-list, so content and personal data never reach logs', () => {
    const sink = fakeSink();
    // Simulates a caller passing untyped data, e.g. spread from an upstream object.
    const fields = { requestId: 'r1', summary: 'Card outage at ACME', email: 'a@b.c' } as Record<
      string,
      unknown
    >;
    createLogger(sink).info('x', fields);
    expect(JSON.parse(String(sink.log.mock.calls[0]?.[0]))).toEqual({
      level: 'info',
      event: 'x',
      requestId: 'r1',
    });
  });

  it('drops values that are not strings or numbers', () => {
    const sink = fakeSink();
    createLogger(sink).info('x', { requestId: { nested: true } } as never);
    expect(JSON.parse(String(sink.log.mock.calls[0]?.[0]))).toEqual({ level: 'info', event: 'x' });
  });
});

describe('errorFields', () => {
  it('describes an error by its code, names and HTTP status, never its message', () => {
    expect(
      errorFields(new UpstreamUnavailable(undefined, { status: 409, cause: new TypeError('x') })),
    ).toEqual({
      errorCode: 'UPSTREAM_UNAVAILABLE',
      errorName: 'UpstreamUnavailable:TypeError',
      status: 409,
    });
    expect(errorFields(new PermissionError())).toEqual({
      errorCode: 'PERMISSION',
      errorName: 'PermissionError',
    });
    expect(errorFields('boom')).toEqual({ errorCode: 'INTERNAL', errorName: 'unknown' });
    const refused = Object.assign(new Error('queue says no'), { errorCode: 'QUEUE_NOT_FOUND' });
    expect(errorFields(new UpstreamUnavailable(undefined, { cause: refused }))).toEqual({
      errorCode: 'UPSTREAM_UNAVAILABLE',
      errorName: 'UpstreamUnavailable:Error',
      upstreamCode: 'QUEUE_NOT_FOUND',
    });
  });
});
