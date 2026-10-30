import { z } from 'zod';
import { boardSchema } from './board';

const obligationKey = z.string().min(1).max(512);

/** Which legal-action dialog the issue panel opens, and for which regime or obligation. */
export const panelDialogSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('decision'), regimeId: z.string().min(1).max(64).optional() }),
  z.object({ kind: z.literal('extend'), obligationKey }),
  z.object({ kind: z.literal('pause'), obligationKey }),
  z.object({ kind: z.literal('resume'), obligationKey }),
  z.object({ kind: z.literal('submit'), obligationKey }),
  z.object({ kind: z.literal('manual') }),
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
});
export type PanelModalContext = z.infer<typeof panelModalContextSchema>;

/** What the modal hands back when an action succeeded; a cancel returns nothing. */
export const panelModalResultSchema = z.object({
  board: boardSchema,
  notice: z.string().min(1).max(500),
});
export type PanelModalResult = z.infer<typeof panelModalResultSchema>;
