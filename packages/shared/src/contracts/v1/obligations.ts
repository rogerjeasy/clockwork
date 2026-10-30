import { z } from 'zod';
import { utcInstantSchema } from '../../schemas';
import { defineContract } from '../define';
import { boardSchema, submissionChannelSchema } from './board';
import { idempotencyKeySchema, obligationKeySchema } from './mutations';

/** Adds an obligation the rule library does not cover (the `manual` regime). */
export const addManualObligation = defineContract({
  version: 'v1',
  area: 'obligations',
  action: 'addManual',
  input: z.strictObject({
    label: z.string().trim().min(1).max(200),
    counterpart: z.string().trim().min(1).max(200),
    dueAt: utcInstantSchema,
    ownerAccountId: z.string().min(1).max(128).nullable(),
    /** The contract clause this notice tracks, from the Impact tab (D16). */
    contractId: z.string().min(1).max(64).optional(),
    idempotencyKey: idempotencyKeySchema,
  }),
  output: boardSchema,
});

/**
 * Records that a notice was sent, which closes the obligation and starts any
 * clock anchored on it. `submittedAt` is the time the person states (a
 * regulator's receipt can predate the recording); the server refuses one in
 * the future or before the clock started, and stores its own time beside it.
 */
export const recordSubmission = defineContract({
  version: 'v1',
  area: 'obligations',
  action: 'recordSubmission',
  input: z.strictObject({
    obligationKey: obligationKeySchema,
    submittedAt: utcInstantSchema,
    channel: submissionChannelSchema,
    reference: z.string().trim().min(1).max(200).nullable(),
    idempotencyKey: idempotencyKeySchema,
  }),
  output: boardSchema,
});
