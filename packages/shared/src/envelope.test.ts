import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ERROR_CODES, envelopeSchema, failure, success } from './envelope';

describe('envelope', () => {
  const schema = envelopeSchema(z.object({ n: z.number() }));

  it('accepts a success envelope with valid data', () => {
    expect(schema.parse(success({ n: 1 }))).toEqual({ ok: true, data: { n: 1 } });
  });

  it('accepts a failure envelope with a known code', () => {
    const value = failure({
      code: 'NOT_FOUND',
      message: 'Gone',
      retryable: false,
      requestId: 'r1',
    });
    expect(schema.parse(value)).toEqual({
      ok: false,
      error: { code: 'NOT_FOUND', message: 'Gone', retryable: false, requestId: 'r1' },
    });
  });

  it('rejects an unknown error code', () => {
    const bad = {
      ok: false,
      error: { code: 'TEAPOT', message: 'x', retryable: false, requestId: 'r' },
    };
    expect(schema.safeParse(bad).success).toBe(false);
  });

  it('rejects success data that does not match the contract', () => {
    expect(schema.safeParse({ ok: true, data: { n: 'one' } }).success).toBe(false);
  });

  it('tolerates fields added later in the same version and drops them (tolerant reader)', () => {
    const newer = {
      ok: false,
      meta: { degraded: ['graph'] },
      error: {
        code: 'INTERNAL',
        message: 'x',
        retryable: false,
        requestId: 'r',
        hint: 'later field',
      },
    };
    expect(schema.parse(newer)).toEqual({
      ok: false,
      error: { code: 'INTERNAL', message: 'x', retryable: false, requestId: 'r' },
    });
    expect(schema.parse({ ok: true, data: { n: 1, added: true }, meta: {} })).toEqual({
      ok: true,
      data: { n: 1 },
    });
  });

  it('lists every code from the error taxonomy', () => {
    expect(ERROR_CODES).toEqual([
      'UNAUTHENTICATED',
      'VALIDATION',
      'PERMISSION',
      'CONSENT_REQUIRED',
      'NOT_FOUND',
      'CONFIG',
      'UPSTREAM_UNAVAILABLE',
      'RATE_LIMITED',
      'RULE',
      'INTEGRITY',
      'INTERNAL',
    ]);
  });
});
