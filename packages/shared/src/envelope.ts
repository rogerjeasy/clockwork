import { z } from 'zod';

/**
 * Every error code a Clockwork callable can return. Mirrors the error taxonomy
 * in ARCHITECTURE.md §18, plus UNAUTHENTICATED and INTERNAL for the handler edge.
 */
export const ERROR_CODES = [
  'UNAUTHENTICATED',
  'VALIDATION',
  'PERMISSION',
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

/** The only error shape a caller ever sees. Strict, so nothing internal can ride along. */
export const errorBodySchema = z.strictObject({
  code: errorCodeSchema,
  message: z.string().min(1).max(500),
  retryable: z.boolean(),
  requestId: z.string().min(1).max(100),
});
export type ErrorBody = z.infer<typeof errorBodySchema>;

/** Schema for the response envelope around a contract's output schema. */
export function envelopeSchema<T extends z.ZodType>(data: T) {
  return z.discriminatedUnion('ok', [
    z.strictObject({ ok: z.literal(true), data }),
    z.strictObject({ ok: z.literal(false), error: errorBodySchema }),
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
