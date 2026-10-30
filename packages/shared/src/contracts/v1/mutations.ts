import { z } from 'zod';

/** Every mutation carries one, because async delivery and retries are at-least-once. */
export const idempotencyKeySchema = z.uuid();

/** A human justification recorded with a legal action. */
export const reasonSchema = z.string().trim().min(1).max(2000);

/** Obligation keys: `entity:regime:kind` or `manual:id`. */
export const obligationKeySchema = z.string().min(3).max(300);
