import { fromEpochMs, toEpochMs } from '../time';

// Drill Mode's virtual timeline (F10, ADR-39). A drill incident's clocks run on
// it, in the server and in every countdown, so a four-hour clock passes in four
// minutes at 60×. One pure mapping, shared by both sides, so they never disagree.

/** The compressions a drill may run at; 60× is the default (PRODUCT.md F10). */
export const DRILL_COMPRESSIONS = [15, 60, 240, 720] as const;
export type DrillCompression = (typeof DRILL_COMPRESSIONS)[number];
export const DEFAULT_DRILL_COMPRESSION: DrillCompression = 60;

/** How a drill's virtual time relates to real time. Instants are UTC ISO-8601. */
export interface DrillTimeline {
  /** Where both timelines meet: the drill incident's Created time, its awareness. */
  readonly startedAt: string;
  readonly compression: number;
  /**
   * The real instant the drill stopped, or will stop at the latest (its time
   * limit). Virtual time stands still from then on, so an ended drill's board
   * reads the same forever.
   */
  readonly stopsAt: string;
}

/**
 * The virtual instant, in epoch ms, at real instant `realMs`:
 * start + (real − start) × compression, clamped to the drill's run.
 */
export function virtualEpochMs(timeline: DrillTimeline, realMs: number): number {
  const start = toEpochMs(timeline.startedAt);
  const real = Math.min(Math.max(realMs, start), toEpochMs(timeline.stopsAt));
  return start + (real - start) * timeline.compression;
}

/** The virtual instant at real instant `realIso`, as a UTC ISO-8601 string. */
export function virtualInstant(timeline: DrillTimeline, realIso: string): string {
  return fromEpochMs(virtualEpochMs(timeline, toEpochMs(realIso)));
}

/**
 * The real instant (epoch ms) the drill's clock read `virtualMs`, or null
 * outside the span it runs: before the start, or from the stop on, the clock
 * stands still, so no one real instant matches.
 */
export function realEpochMs(timeline: DrillTimeline, virtualMs: number): number | null {
  const start = toEpochMs(timeline.startedAt);
  const stop = toEpochMs(timeline.stopsAt);
  if (virtualMs < start || virtualMs >= virtualEpochMs(timeline, stop)) return null;
  return start + (virtualMs - start) / timeline.compression;
}

/** A span of real time as the drill's clocks count it. */
export function virtualSpanMs(timeline: Pick<DrillTimeline, 'compression'>, realMs: number) {
  return realMs * timeline.compression;
}

/** A span of the drill's time as it passes in real time. */
export function realSpanMs(timeline: Pick<DrillTimeline, 'compression'>, virtualMs: number) {
  return virtualMs / timeline.compression;
}
