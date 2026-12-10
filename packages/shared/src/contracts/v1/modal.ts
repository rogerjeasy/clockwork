import { z } from 'zod';
import { roleSchema, utcInstantSchema } from '../../schemas';
import { awarenessViewSchema } from './awareness';
import { boardSchema, filedDraftSchema } from './board';
import { classifyViewSchema, incidentFactPathSchema } from './classify';
import { draftsViewSchema } from './drafts';
import { impactViewSchema } from './impact';
import { seedViewSchema } from './seed';

const obligationKey = z.string().min(1).max(512);

/** Which legal-action dialog the issue panel opens, and for which regime or obligation. */
export const panelDialogSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('decision'),
    regimeId: z.string().min(1).max(64).optional(),
    /** The outcome the checklist suggests, pre-selected (F2). */
    outcome: z.string().min(1).max(64).optional(),
    /** The facts hash the person saw, which the decision binds to (F2 D10). */
    factsHash: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .optional(),
  }),
  z.object({ kind: z.literal('extend'), obligationKey }),
  z.object({ kind: z.literal('pause'), obligationKey }),
  z.object({ kind: z.literal('resume'), obligationKey }),
  z.object({
    kind: z.literal('submit'),
    obligationKey,
    /** Opened from the Drafts tab: the saved version being filed (F5.2 E8). */
    draft: filedDraftSchema.optional(),
    /** The roles still to approve that version, as the Drafts tab saw them (F6 A5). */
    unapproved: z.array(roleSchema).max(6).optional(),
    /**
     * The latest version with every approval, when a newer one awaits approval:
     * the person says which of the two was filed (F6 A5).
     */
    approvedDraft: filedDraftSchema.optional(),
  }),
  z.object({
    kind: z.literal('manual'),
    /** Filled from a contract clause on the Impact tab ("Track as obligation"). */
    prefill: z
      .object({
        label: z.string().min(1).max(200),
        counterpart: z.string().min(1).max(200),
        dueAt: utcInstantSchema,
        contractId: z.string().min(1).max(64),
      })
      .optional(),
  }),
  z.object({ kind: z.literal('services') }),
  z.object({
    kind: z.literal('fact'),
    path: incidentFactPathSchema,
    entityId: z.string().min(1).max(64).nullable(),
  }),
  /** Edits one field of a notice (F5 D8). */
  z.object({ kind: z.literal('draftField'), obligationKey, fieldId: z.string().min(1).max(64) }),
  /** Compares two saved versions of a notice. */
  z.object({ kind: z.literal('draftCompare'), obligationKey }),
  /** Reviews the latest saved version of a notice and approves it (DESIGN.md S6, F6 A7). */
  z.object({
    kind: z.literal('draftApprove'),
    obligationKey,
    /** Approve the demo's own text with four-eyes waived (ADR-52). */
    waiveFourEyes: z.literal(true).optional(),
  }),
  /** Takes back the caller's own approval of the latest version in one role (F6.2 R1). */
  z.object({ kind: z.literal('draftWithdraw'), obligationKey, role: roleSchema }),
  /** Reviews the incident's awareness against its earliest signs and records it (F13). */
  z.object({ kind: z.literal('awareness') }),
]);
export type PanelDialog = z.infer<typeof panelDialogSchema>;

/**
 * What the panel passes to its Forge modal: the dialog, and the board the
 * person was looking at, so a pause or extension binds to the deadline they
 * saw. It crosses an iframe boundary, so the modal validates it.
 */
export const panelModalContextSchema = z.object({
  v: z.literal(1),
  dialog: panelDialogSchema,
  board: boardSchema,
  /** The impact the person saw, for the affected-services dialog. */
  impact: impactViewSchema.optional(),
  /** The classification the person saw, for the fact and decision dialogs. */
  classify: classifyViewSchema.optional(),
  /** The notice the person saw, for the draft dialogs. */
  drafts: draftsViewSchema.optional(),
  /** The signs the person saw, which the awareness dialog binds its recording to (F13). */
  awareness: awarenessViewSchema.optional(),
});
export type PanelModalContext = z.infer<typeof panelModalContextSchema>;

/** What the modal hands back when an action succeeded; a cancel returns nothing. */
export const panelModalResultSchema = z.object({
  board: boardSchema,
  notice: z.string().min(1).max(500),
});
export type PanelModalResult = z.infer<typeof panelModalResultSchema>;

/**
 * What the Setup page passes to its Forge modal (F12): the dialog, and the
 * demo as the person saw it, so the dialog lists what goes and what stays.
 */
export const setupModalContextSchema = z.object({
  v: z.literal(1),
  dialog: z.object({ kind: z.literal('removeDemo') }),
  seed: seedViewSchema,
});
export type SetupModalContext = z.infer<typeof setupModalContextSchema>;

/** What the remove dialog hands back once removing has started; a cancel returns nothing. */
export const seedModalResultSchema = z.object({ seed: seedViewSchema });
export type SeedModalResult = z.infer<typeof seedModalResultSchema>;

/** What the affected-services dialog hands back when it saved. */
export const impactModalResultSchema = z.object({
  impact: impactViewSchema,
  notice: z.string().min(1).max(500),
});
export type ImpactModalResult = z.infer<typeof impactModalResultSchema>;

/** What the fact dialog hands back when it saved. */
export const classifyModalResultSchema = z.object({
  classify: classifyViewSchema,
  notice: z.string().min(1).max(500),
});
export type ClassifyModalResult = z.infer<typeof classifyModalResultSchema>;

/** What a draft dialog hands back when it saved. */
export const draftsModalResultSchema = z.object({
  drafts: draftsViewSchema,
  notice: z.string().min(1).max(500),
});
export type DraftsModalResult = z.infer<typeof draftsModalResultSchema>;
