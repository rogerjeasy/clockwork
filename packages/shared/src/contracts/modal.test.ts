import { describe, expect, it } from 'vitest';
import { SAMPLE_BOARD } from '../testing/sampleBoard';
import { panelModalContextSchema, panelModalResultSchema } from './v1/modal';

describe('panel modal contract', () => {
  it('carries which dialog to open and the board the person saw', () => {
    for (const dialog of [
      { kind: 'decision' },
      { kind: 'decision', regimeId: 'eu-dora' },
      { kind: 'extend', obligationKey: 'a:b:c' },
      { kind: 'pause', obligationKey: 'a:b:c' },
      { kind: 'resume', obligationKey: 'a:b:c' },
      { kind: 'submit', obligationKey: 'a:b:c' },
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
