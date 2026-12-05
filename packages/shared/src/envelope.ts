import { z } from 'zod';

/**
 * Every error code a Clockwork callable can return. Mirrors the error taxonomy
 * in ARCHITECTURE.md §18, plus UNAUTHENTICATED and INTERNAL for the handler edge.
 */
export const ERROR_CODES = [
  'UNAUTHENTICATED',
  'VALIDATION',
  'PERMISSION',
  // A Rovo or MCP client the user has not given consent to act as them (ADR-37).
  'CONSENT_REQUIRED',
  'NOT_FOUND',
  'CONFIG',
  'UPSTREAM_UNAVAILABLE',
  'RATE_LIMITED',
  'RULE',
  'INTEGRITY',
  'INTERNAL',
] as const;

export const errorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

/**
 * The only error shape a caller ever sees. Readers are tolerant: fields added
 * later in the same version are dropped, not rejected (docs/standards/api.md).
 * What the server may put here is fixed by construction: `failure()` takes an
 * ErrorBody, and defineHandler builds it only from AppError fields.
 */
export const errorBodySchema = z.object({
  code: errorCodeSchema,
  message: z.string().min(1).max(500),
  retryable: z.boolean(),
  requestId: z.string().min(1).max(100),
});
export type ErrorBody = z.infer<typeof errorBodySchema>;

/** Schema for the response envelope around a contract's output schema; tolerant of added fields. */
export function envelopeSchema<T extends z.ZodType>(data: T) {
  return z.discriminatedUnion('ok', [
    z.object({ ok: z.literal(true), data }),
    z.object({ ok: z.literal(false), error: errorBodySchema }),
  ]);
}

export type Envelope<T> =
  { readonly ok: true; readonly data: T } | { readonly ok: false; readonly error: ErrorBody };

/** Wraps a successful result. */
export function success<T>(data: T): Envelope<T> {
  return { ok: true, data };
}

/** Wraps an error that is safe to show a user. */
export function failure(error: ErrorBody): Envelope<never> {
  return { ok: false, error };
}
