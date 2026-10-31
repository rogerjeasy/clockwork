import { describe, expect, it } from 'vitest';
import { SAMPLE_BOARD } from '../testing/sampleBoard';
import { SAMPLE_DRAFTS } from '../testing/sampleDrafts';
import {
  draftsModalResultSchema,
  panelModalContextSchema,
  panelModalResultSchema,
} from './v1/modal';

describe('panel modal contract', () => {
  it('carries which dialog to open and the board the person saw', () => {
    for (const dialog of [
      { kind: 'decision' },
      { kind: 'decision', regimeId: 'eu-dora' },
      { kind: 'extend', obligationKey: 'a:b:c' },
      { kind: 'pause', obligationKey: 'a:b:c' },
      { kind: 'resume', obligationKey: 'a:b:c' },
      { kind: 'submit', obligationKey: 'a:b:c' },
      // From the Drafts tab: the version filed and the roles still to approve it (F6 A5).
      {
        kind: 'submit',
        obligationKey: 'a:b:c',
        draft: { version: 2, contentHash: 'a'.repeat(64) },
        unapproved: ['legal'],
        approvedDraft: { version: 1, contentHash: 'b'.repeat(64) },
      },
      { kind: 'draftApprove', obligationKey: 'a:b:c' },
      { kind: 'draftWithdraw', obligationKey: 'a:b:c', role: 'legal' },
      { kind: 'manual' },
    ]) {
      expect(panelModalContextSchema.safeParse({ v: 1, dialog, board: SAMPLE_BOARD }).success).toBe(
        true,
      );
    }
  });

  it('refuses a context it does not know, so a stale modal shows an error instead', () => {
    expect(
      panelModalContextSchema.safeParse({ v: 2, dialog: { kind: 'manual' }, board: SAMPLE_BOARD })
        .success,
    ).toBe(false);
    expect(
      panelModalContextSchema.safeParse({ v: 1, dialog: { kind: 'delete' }, board: SAMPLE_BOARD })
        .success,
    ).toBe(false);
    expect(
      panelModalContextSchema.safeParse({ v: 1, dialog: { kind: 'extend' }, board: SAMPLE_BOARD })
        .success,
    ).toBe(false);
  });

  it('returns the new board and the notice, and nothing when the person cancelled', () => {
    expect(
      panelModalResultSchema.safeParse({ board: SAMPLE_BOARD, notice: 'Clock paused.' }).success,
    ).toBe(true);
    expect(panelModalResultSchema.safeParse(undefined).success).toBe(false);
    expect(panelModalResultSchema.safeParse({ notice: 'x' }).success).toBe(false);
  });
});

describe('draft dialogs (F5 D8)', () => {
  it('carry the notice the person saw, and hand back the saved view', () => {
    const context = {
      v: 1,
      dialog: { kind: 'draftField', obligationKey: 'a:b:c', fieldId: '2.4' },
      board: SAMPLE_BOARD,
      drafts: SAMPLE_DRAFTS,
    };
    expect(panelModalContextSchema.safeParse(context).success).toBe(true);
    expect(
      draftsModalResultSchema.safeParse({ drafts: SAMPLE_DRAFTS, notice: 'Saved' }).success,
    ).toBe(true);
  });
});
