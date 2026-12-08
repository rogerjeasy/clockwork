import { cssMap, cx } from '@atlaskit/css';
import { Box, Inline } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import type { Timing } from '@clockwork/shared/clock';
import { COPY } from '../copy';
import { formatSpan } from './countdown';
import type { Tone } from './statePresentation';

/** The countdown sentence for a clock at `now` (epoch ms). */
export function countdownText(props: {
  dueAt: string;
  timing: Timing;
  now: number;
  /** An undecided obligation's backstop, owed only if the incident is notifiable. */
  ifNotifiable?: boolean;
}): string {
  const left = Date.parse(props.dueAt) - props.now;
  const span = formatSpan(left);
  const conditional = props.ifNotifiable === true;
  switch (props.timing) {
    case 'overdue':
      return conditional ? COPY.countdown.overdueIfNotifiable(span) : COPY.countdown.overdue(span);
    case 'target':
      return COPY.countdown.target(span);
    case 'target_passed':
      return COPY.countdown.targetPassed(span);
    case 'running':
    case 'due_soon':
      return conditional ? COPY.countdown.leftIfNotifiable(span) : COPY.countdown.left(span);
  }
}

const SEGMENTS = 10;

/** How many of the ten segments are filled: one per tenth of the clock elapsed. */
export function filledSegments(startMs: number, dueMs: number, nowMs: number): number {
  if (dueMs <= startMs) return SEGMENTS;
  const share = (nowMs - startMs) / (dueMs - startMs);
  return Math.min(SEGMENTS, Math.max(0, Math.floor(share * SEGMENTS)));
}

// Ten token-coloured segments, as in DESIGN.md S2 (▰▰▰▱▱): no inline widths.
const segment = cssMap({
  root: {
    flexGrow: 1,
    // Sizes, not spacing: a segment is a thin bar that shrinks with the panel.
    minWidth: '2px',
    height: '6px',
    borderRadius: token('radius.xsmall'),
  },
  empty: { backgroundColor: token('color.background.neutral') },
  neutral: { backgroundColor: token('color.background.neutral.bold') },
  information: { backgroundColor: token('color.background.information.bold') },
  warning: { backgroundColor: token('color.background.warning.bold') },
  danger: { backgroundColor: token('color.background.danger.bold') },
  success: { backgroundColor: token('color.background.success.bold') },
  discovery: { backgroundColor: token('color.background.discovery.bold') },
});

const track = cssMap({ root: { width: '100%', minWidth: '0' } });

/**
 * Ten token-coloured segments, `filled` of them in the tone: the one bar for a
 * clock's elapsed time and for a share on the portfolio (F11). Decorative: the
 * caller states the value in words or through its own accessible role.
 */
export function SegmentBar(props: { filled: number; tone: Tone }) {
  return (
    <Inline space="space.025">
      {Array.from({ length: SEGMENTS }, (_, index) => (
        <Box
          key={index}
          xcss={cx(segment.root, index < props.filled ? segment[props.tone] : segment.empty)}
        />
      ))}
    </Inline>
  );
}

/** How many of the ten segments a share of a whole fills: none for nothing, at least one for anything. */
export function shareSegments(part: number, whole: number): number {
  if (part <= 0 || whole <= 0) return 0;
  return Math.max(1, Math.min(SEGMENTS, Math.round((part / whole) * SEGMENTS)));
}

/** How much of a clock has elapsed, in the state's colour. */
export function ClockProgress(props: {
  startedAt: string;
  dueAt: string;
  tone: Tone;
  now: number;
  label: string;
}) {
  const filled = filledSegments(Date.parse(props.startedAt), Date.parse(props.dueAt), props.now);
  return (
    <Box
      xcss={track.root}
      role="progressbar"
      aria-label={props.label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={(filled / SEGMENTS) * 100}
      aria-valuetext={COPY.progress((filled / SEGMENTS) * 100)}
    >
      <SegmentBar filled={filled} tone={props.tone} />
    </Box>
  );
}
