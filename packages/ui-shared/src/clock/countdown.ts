// Countdown text (DESIGN.md S2): "27d 3h", "2h 14m", "47m", then seconds in the
// last five minutes. Always rounded down, so the board never shows more time
// than is left.

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const FINAL_MINUTES = 5 * MINUTE;

/** A span of time as countdown text; overdue spans are formatted by their size. */
export function formatSpan(ms: number): string {
  const span = Math.abs(ms);
  const days = Math.floor(span / DAY);
  const hours = Math.floor((span % DAY) / HOUR);
  const minutes = Math.floor((span % HOUR) / MINUTE);
  const seconds = Math.floor((span % MINUTE) / SECOND);
  if (span >= DAY) return `${String(days)}d ${String(hours)}h`;
  if (span >= HOUR) return `${String(hours)}h ${String(minutes)}m`;
  if (span >= FINAL_MINUTES) return `${String(minutes)}m`;
  return `${String(minutes)}m ${String(seconds)}s`;
}

/** How often a countdown must refresh: every second only near the deadline. */
export function refreshEveryMs(leftMs: number): number {
  return leftMs >= 0 && leftMs < FINAL_MINUTES ? SECOND : MINUTE;
}
