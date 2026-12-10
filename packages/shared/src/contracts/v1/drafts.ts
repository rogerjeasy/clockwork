import { z } from 'zod';
import { FIELD_TYPES, REQUIREMENTS } from '../../rules/templateTypes';
import { issueKeySchema, roleSchema, utcInstantSchema } from '../../schemas';
import { defineContract } from '../define';
import { obligationStateSchema } from './board';
import { idempotencyKeySchema } from './mutations';

// The Drafts tab (DESIGN.md S5, F5): an incident's notices, field by field,
// each value with where it came from. Tolerant objects; closed enums
// (docs/standards/api.md). Draft values reach only callers with a draft role.

const id = z.string().min(1).max(200);
const text = z.string().min(1).max(1500);
const hash = z.string().regex(/^[0-9a-f]{64}$/);

/** A field's value: text, a number, yes/no, or a list of choice codes or countries. */
export const draftValueSchema = z.union([
  z.string().max(10_000),
  z.number(),
  z.boolean(),
  z.array(z.string().max(200)).max(100),
]);

const sourceSchema = z.object({
  path: id,
  label: text,
  /** Where a person supplies it when it is missing. */
  supplyAt: z.enum(['incident', 'profile', 'impact', 'classify', 'decision', 'submission']),
});

/** Words an agent proposed for a narrative field (F5.3): a proposal, never a value. */
export const proposalViewSchema = z.object({
  id,
  text: z.string().min(1).max(8_000),
  /** What the agent says it wrote from. */
  basis: z.string().max(1000).nullable(),
  via: z.enum(['agent']),
  /** Who ran the agent. */
  by: id,
  at: utcInstantSchema,
  /** Times the words state, and whether each is before the awareness the clocks count from. */
  times: z
    .array(z.object({ at: utcInstantSchema, quote: text, beforeAwareness: z.boolean() }))
    .max(50),
});
export type ProposalView = z.infer<typeof proposalViewSchema>;

export const draftFieldSchema = z.object({
  id,
  label: text,
  /** What the law asks for, in its words. */
  description: z.string().min(1).max(1500),
  type: z.enum(FIELD_TYPES),
  choices: z.array(z.object({ code: id, label: text })).optional(),
  contact: z.boolean(),
  guidance: text.nullable(),
  required: z.enum(REQUIREMENTS),
  condition: text.nullable(),
  value: draftValueSchema.nullable(),
  origin: z.enum(['filled', 'edited', 'person', 'missing']),
  sources: z.array(sourceSchema),
  missing: z.array(sourceSchema),
  /** For a person's field: the sources to look at, with what Clockwork knows of each. */
  lookAt: z.array(sourceSchema.extend({ value: draftValueSchema.nullable() })),
  /** A filled value the facts now give differently than the saved version. */
  changedSince: z.object({ fresh: draftValueSchema.nullable() }).nullable(),
  /** Text that should not leave the incident unreviewed (F5 D7). */
  findings: z.array(
    z.object({ kind: z.enum(['card', 'iban', 'email', 'phone']), start: z.int(), end: z.int() }),
  ),
  /** Whether an agent may propose this field's words (F5.3). Added after v1 shipped. */
  proposable: z.boolean().optional(),
  /** Words an agent proposed, waiting for a person to accept or dismiss (F5.3). Added after v1 shipped. */
  proposal: proposalViewSchema.optional(),
});
export type DraftFieldView = z.infer<typeof draftFieldSchema>;

const versionSchema = z.object({
  number: z.int().positive(),
  savedAt: utcInstantSchema,
  savedBy: id,
  contentHash: hash,
});

/**
 * A notice's approvals (F6): the roles its rule requires, every approval of any
 * version (one applies only to its own version, A1), the roles the caller may
 * approve the latest version as, and why not when there are none.
 */
export const approvalViewSchema = z.object({
  required: z.array(roleSchema).max(6),
  approvals: z
    .array(
      z.object({
        version: z.int().positive(),
        role: roleSchema,
        by: id,
        at: utcInstantSchema,
        comment: z.string().min(1).max(1000).nullable(),
        /** Four-eyes was waived on demo data (ADR-52). Added after v1 shipped. */
        fourEyesWaived: z.literal('demo').optional(),
      }),
    )
    // Up to one per role per version: 500 versions times the six roles.
    .max(3000),
  canApproveAs: z.array(roleSchema).max(6),
  /**
   * The roles the caller may approve only with four-eyes waived, because the
   * incident is Clockwork's demo data and they wrote the text or approved
   * another role (ADR-52). Empty on a real incident. Added after v1 shipped.
   */
  demoWaiver: z.array(roleSchema).max(6).optional(),
  /** Approvals taken back before filing, with the reason (F6.2 R1). Added after v1 shipped. */
  withdrawals: z
    .array(
      z.object({
        version: z.int().positive(),
        role: roleSchema,
        by: id,
        at: utcInstantSchema,
        reason: z.string().min(1).max(1000),
      }),
    )
    .max(3000)
    .optional(),
  /** The latest request for approval of this notice (F6.2 R2). Added after v1 shipped. */
  requested: z
    .object({
      version: z.int().positive(),
      by: id,
      at: utcInstantSchema,
      mentioned: z.array(id).max(10),
      /** False when Jira did not post the comment, so nobody was asked (F6.2 R4). */
      notified: z.boolean().optional(),
    })
    .nullable()
    .optional(),
  /** Whether the caller may request approval of the latest version now. Added after v1 shipped. */
  canRequest: z.boolean().optional(),
  blocked: z
    .enum([
      'not_required',
      'not_saved',
      'missing_required',
      'earlier_edition',
      'done',
      'four_eyes',
      'already_approved',
      'no_role',
    ])
    .nullable(),
});
export type ApprovalView = z.infer<typeof approvalViewSchema>;

export const draftsViewSchema = z.object({
  issueKey: issueKeySchema,
  generatedAt: utcInstantSchema,
  /** The obligations whose notices the caller may see, in board order. */
  obligations: z
    .array(
      z.object({
        key: id,
        title: text,
        counterpart: text,
        entityName: text.nullable(),
        state: obligationStateSchema,
        dueAt: utcInstantSchema.nullable(),
        awaitingDecision: z.boolean(),
        /** False when Clockwork has no template for it (a regime added later). */
        hasTemplate: z.boolean(),
        latestVersion: z.int().positive().nullable(),
        /** Whether its latest version has every approval its rule requires (F6 A8). */
        approval: z.enum(['not_required', 'awaiting', 'approved']).optional(),
      }),
    )
    .max(300),
  selected: z
    .object({
      obligationKey: id,
      template: z.object({
        regime: id,
        version: id,
        name: text,
        report: z.object({ id, label: text }),
        citation: z.object({ ref: text, url: z.url().optional() }),
      }),
      fields: z.array(draftFieldSchema).max(200),
      /** The saved version shown; null before the first save. */
      version: versionSchema.nullable(),
      versions: z.array(versionSchema).max(500),
      /** Who must approve, who has, and what the caller may do (F6 A8). Added after v1 shipped. */
      approval: approvalViewSchema.optional(),
    })
    .nullable(),
  people: z.array(z.object({ accountId: id, displayName: text })).max(100),
});
export type DraftsView = z.infer<typeof draftsViewSchema>;

export const getDrafts = defineContract({
  version: 'v1',
  area: 'drafts',
  action: 'get',
  input: z.strictObject({ obligationKey: id.nullable() }),
  output: draftsViewSchema,
});

export const saveDraft = defineContract({
  version: 'v1',
  area: 'drafts',
  action: 'save',
  input: z.strictObject({
    obligationKey: id,
    /** The version the edits were made on; null for the first save. A newer one refuses the save. */
    basedOn: z.int().positive().nullable(),
    /** Changed fields only; null goes back to Clockwork's fill, or empties a person's field. */
    edits: z
      .record(z.string().min(1).max(64), draftValueSchema.nullable())
      .refine((edits) => Object.keys(edits).length <= 100, 'At most 100 fields per save.'),
    /** Update every field Clockwork fills to today's facts, leaving what people wrote. */
    refill: z.boolean(),
    /** Text fields whose flagged details (F5 D7) are replaced by a note of what was removed. */
    mask: z.array(z.string().min(1).max(64)).max(200).optional(),
    /** Proposals (F5.3) whose words this save takes in, each into its own field. */
    accepted: z.array(id).max(20).optional(),
    idempotencyKey: idempotencyKeySchema,
  }),
  output: draftsViewSchema,
});

/** Turns a proposal down (F5.3), as evidence; the notice does not change. */
export const dismissProposal = defineContract({
  version: 'v1',
  area: 'drafts',
  action: 'dismissProposal',
  input: z.strictObject({
    obligationKey: id,
    proposalId: id,
    idempotencyKey: idempotencyKeySchema,
  }),
  output: draftsViewSchema,
});

export const compareDrafts = defineContract({
  version: 'v1',
  area: 'drafts',
  action: 'compare',
  input: z.strictObject({
    obligationKey: id,
    from: z.int().positive(),
    to: z.int().positive(),
  }),
  output: z.object({
    changes: z
      .array(
        z.object({
          fieldId: id,
          label: text,
          before: draftValueSchema.nullable(),
          after: draftValueSchema.nullable(),
        }),
      )
      .max(200),
  }),
});

/**
 * Approves a saved version of a notice in one role (F6 A1–A4): bound to the
 * version and the hash the approver saw, refused if a newer version exists,
 * a required field is empty, or the approver saved it (four-eyes).
 */
export const approveDraft = defineContract({
  version: 'v1',
  area: 'drafts',
  action: 'approve',
  input: z.strictObject({
    obligationKey: id,
    version: z.int().positive(),
    contentHash: hash,
    role: roleSchema,
    /** "I have reviewed the facts and the draft" (DESIGN.md S6). */
    attested: z.literal(true),
    comment: z.string().trim().min(1).max(1000).nullable(),
    /**
     * Approve with four-eyes waived: accepted only on Clockwork's demo data,
     * never on a real incident or a drill, and recorded (ADR-52).
     */
    waiveFourEyes: z.literal(true).optional(),
    idempotencyKey: idempotencyKeySchema,
  }),
  output: draftsViewSchema,
});

/**
 * Takes back the caller's own approval of a version, with the reason, while
 * the notice is not yet filed (F6.2 R1).
 */
export const withdrawApproval = defineContract({
  version: 'v1',
  area: 'drafts',
  action: 'withdrawApproval',
  input: z.strictObject({
    obligationKey: id,
    version: z.int().positive(),
    role: roleSchema,
    reason: z.string().trim().min(1).max(1000),
    idempotencyKey: idempotencyKeySchema,
  }),
  output: draftsViewSchema,
});

/**
 * Asks for approval of the latest version in an internal comment that
 * @mentions who could give it (F6.2 R2). `notified` is false when the request
 * was recorded but Jira refused the comment.
 */
export const requestApproval = defineContract({
  version: 'v1',
  area: 'drafts',
  action: 'requestApproval',
  input: z.strictObject({
    obligationKey: id,
    version: z.int().positive(),
    idempotencyKey: idempotencyKeySchema,
  }),
  output: z.object({ drafts: draftsViewSchema, notified: z.boolean() }),
});

/** The formats a notice is exported in (F5.2 E5, E6). */
export const NOTICE_FORMATS = ['pdf', 'json'] as const;
export type NoticeFormat = (typeof NOTICE_FORMATS)[number];

/**
 * A saved version of a notice as a file (F5.2 E1): built on the server, with
 * flagged details masked, and recorded as evidence of who took it. Refused
 * while a required field is empty.
 */
export const exportDraft = defineContract({
  version: 'v1',
  area: 'drafts',
  action: 'export',
  input: z.strictObject({
    obligationKey: id,
    version: z.int().positive(),
    format: z.enum(NOTICE_FORMATS),
    idempotencyKey: idempotencyKeySchema,
  }),
  output: z.object({
    filename: z.string().min(1).max(200),
    mediaType: z.enum(['application/pdf', 'application/json']),
    /** The file itself; Forge resolver responses are JSON, so bytes travel as base64. */
    base64: z.base64().max(4_000_000),
    /** Flagged details masked in the file (F5.2 E3). */
    masked: z.int().nonnegative(),
    /** True when the PDF writes some characters without accents or as "?" (F5.2 E6). */
    approximated: z.boolean(),
  }),
});
