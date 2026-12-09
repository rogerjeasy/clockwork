import { cssMap, cx } from '@atlaskit/css';
import { Box, Pressable, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import { formatDual } from '@clockwork/shared/time';
import { StateFill } from '@clockwork/ui-shared';
import type { ReactNode } from 'react';
import { TIMELINE_COPY } from '../../copy';
import type { Bar, Marker, MarkerKind } from './timeline';
import { COLUMNS } from './timeline';

const T = TIMELINE_COPY;

// The 48-column grid (spec D6): a bar starts on line `from` and ends on line
// `to`, both 0 to 48. Compiled extracts styles at build time and only from
// this module, so every line has its own static entry here.
/** Starts an item on grid line `cN` (0-based). */
const START = cssMap({
  c0: { gridColumnStart: '1' },
  c1: { gridColumnStart: '2' },
  c2: { gridColumnStart: '3' },
  c3: { gridColumnStart: '4' },
  c4: { gridColumnStart: '5' },
  c5: { gridColumnStart: '6' },
  c6: { gridColumnStart: '7' },
  c7: { gridColumnStart: '8' },
  c8: { gridColumnStart: '9' },
  c9: { gridColumnStart: '10' },
  c10: { gridColumnStart: '11' },
  c11: { gridColumnStart: '12' },
  c12: { gridColumnStart: '13' },
  c13: { gridColumnStart: '14' },
  c14: { gridColumnStart: '15' },
  c15: { gridColumnStart: '16' },
  c16: { gridColumnStart: '17' },
  c17: { gridColumnStart: '18' },
  c18: { gridColumnStart: '19' },
  c19: { gridColumnStart: '20' },
  c20: { gridColumnStart: '21' },
  c21: { gridColumnStart: '22' },
  c22: { gridColumnStart: '23' },
  c23: { gridColumnStart: '24' },
  c24: { gridColumnStart: '25' },
  c25: { gridColumnStart: '26' },
  c26: { gridColumnStart: '27' },
  c27: { gridColumnStart: '28' },
  c28: { gridColumnStart: '29' },
  c29: { gridColumnStart: '30' },
  c30: { gridColumnStart: '31' },
  c31: { gridColumnStart: '32' },
  c32: { gridColumnStart: '33' },
  c33: { gridColumnStart: '34' },
  c34: { gridColumnStart: '35' },
  c35: { gridColumnStart: '36' },
  c36: { gridColumnStart: '37' },
  c37: { gridColumnStart: '38' },
  c38: { gridColumnStart: '39' },
  c39: { gridColumnStart: '40' },
  c40: { gridColumnStart: '41' },
  c41: { gridColumnStart: '42' },
  c42: { gridColumnStart: '43' },
  c43: { gridColumnStart: '44' },
  c44: { gridColumnStart: '45' },
  c45: { gridColumnStart: '46' },
  c46: { gridColumnStart: '47' },
  c47: { gridColumnStart: '48' },
  c48: { gridColumnStart: '49' },
});

/** Ends an item on grid line `cN` (0-based), or on the last line. */
const END = cssMap({
  c0: { gridColumnEnd: '1' },
  c1: { gridColumnEnd: '2' },
  c2: { gridColumnEnd: '3' },
  c3: { gridColumnEnd: '4' },
  c4: { gridColumnEnd: '5' },
  c5: { gridColumnEnd: '6' },
  c6: { gridColumnEnd: '7' },
  c7: { gridColumnEnd: '8' },
  c8: { gridColumnEnd: '9' },
  c9: { gridColumnEnd: '10' },
  c10: { gridColumnEnd: '11' },
  c11: { gridColumnEnd: '12' },
  c12: { gridColumnEnd: '13' },
  c13: { gridColumnEnd: '14' },
  c14: { gridColumnEnd: '15' },
  c15: { gridColumnEnd: '16' },
  c16: { gridColumnEnd: '17' },
  c17: { gridColumnEnd: '18' },
  c18: { gridColumnEnd: '19' },
  c19: { gridColumnEnd: '20' },
  c20: { gridColumnEnd: '21' },
  c21: { gridColumnEnd: '22' },
  c22: { gridColumnEnd: '23' },
  c23: { gridColumnEnd: '24' },
  c24: { gridColumnEnd: '25' },
  c25: { gridColumnEnd: '26' },
  c26: { gridColumnEnd: '27' },
  c27: { gridColumnEnd: '28' },
  c28: { gridColumnEnd: '29' },
  c29: { gridColumnEnd: '30' },
  c30: { gridColumnEnd: '31' },
  c31: { gridColumnEnd: '32' },
  c32: { gridColumnEnd: '33' },
  c33: { gridColumnEnd: '34' },
  c34: { gridColumnEnd: '35' },
  c35: { gridColumnEnd: '36' },
  c36: { gridColumnEnd: '37' },
  c37: { gridColumnEnd: '38' },
  c38: { gridColumnEnd: '39' },
  c39: { gridColumnEnd: '40' },
  c40: { gridColumnEnd: '41' },
  c41: { gridColumnEnd: '42' },
  c42: { gridColumnEnd: '43' },
  c43: { gridColumnEnd: '44' },
  c44: { gridColumnEnd: '45' },
  c45: { gridColumnEnd: '46' },
  c46: { gridColumnEnd: '47' },
  c47: { gridColumnEnd: '48' },
  c48: { gridColumnEnd: '49' },
  last: { gridColumnEnd: '-1' },
});

/** The key of grid line `n`; the model keeps every line within 0 to 48. */
const line = (n: number) => `c${String(n)}` as keyof typeof START;

const styles = cssMap({
  // Every row: its label, then the track, a quarter and three quarters.
  row: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 3fr)',
    columnGap: token('space.150'),
    minWidth: '0',
  },
  cell: { minWidth: '0', overflowWrap: 'anywhere', paddingBlock: token('space.050') },
  track: {
    display: 'grid',
    gridTemplateColumns: 'repeat(48, minmax(0, 1fr))',
    gridTemplateRows: 'auto',
    minWidth: '0',
  },
  // A second line under each bar for its ghost.
  trackGhost: { gridTemplateRows: 'auto auto' },
  // Markers run through every line of the row, so they read as one line down the lanes.
  mark: { gridRowStart: '1', gridRowEnd: '-1', minWidth: '0' },
  label: {
    gridRowStart: '1',
    display: 'flex',
    minWidth: '0',
    overflowWrap: 'anywhere',
    paddingInline: token('space.050'),
    paddingBlock: token('space.025'),
  },
  labelEnd: { justifyContent: 'flex-end', textAlign: 'end' },
  // Text sits on the surface, so the other markers' lines pass behind it, not through it.
  text: { minWidth: '0', backgroundColor: token('elevation.surface') },
  across: { gridColumnStart: '1', gridColumnEnd: '-1' },
  bar: {
    gridRowStart: '1',
    display: 'flex',
    minWidth: '0',
    marginBlock: token('space.050'),
    padding: token('space.0'),
    borderRadius: token('radius.small'),
    backgroundColor: token('color.background.neutral.subtle'),
  },
  ghost: {
    gridRowStart: '2',
    minWidth: '0',
    minHeight: '0.75rem',
    marginBlockEnd: token('space.050'),
    borderRadius: token('radius.small'),
    borderWidth: token('border.width.selected'),
    borderStyle: 'dashed',
    borderColor: token('color.border.bold'),
  },
});

// Each marker's line: its colour and dash, on the side of the box it sits on.
const lines = cssMap({
  signStart: {
    borderInlineStartWidth: token('border.width.selected'),
    borderInlineStartStyle: 'dashed',
    borderInlineStartColor: token('color.border.warning'),
  },
  signEnd: {
    borderInlineEndWidth: token('border.width.selected'),
    borderInlineEndStyle: 'dashed',
    borderInlineEndColor: token('color.border.warning'),
  },
  awarenessStart: {
    borderInlineStartWidth: token('border.width'),
    borderInlineStartStyle: 'solid',
    borderInlineStartColor: token('color.border.bold'),
  },
  awarenessEnd: {
    borderInlineEndWidth: token('border.width'),
    borderInlineEndStyle: 'solid',
    borderInlineEndColor: token('color.border.bold'),
  },
  decisionStart: {
    borderInlineStartWidth: token('border.width'),
    borderInlineStartStyle: 'dashed',
    borderInlineStartColor: token('color.border.discovery'),
  },
  decisionEnd: {
    borderInlineEndWidth: token('border.width'),
    borderInlineEndStyle: 'dashed',
    borderInlineEndColor: token('color.border.discovery'),
  },
  nowStart: {
    borderInlineStartWidth: token('border.width.selected'),
    borderInlineStartStyle: 'solid',
    borderInlineStartColor: token('color.border.brand'),
  },
  nowEnd: {
    borderInlineEndWidth: token('border.width.selected'),
    borderInlineEndStyle: 'solid',
    borderInlineEndColor: token('color.border.brand'),
  },
});

/**
 * Where a marker's box sits so its edge is on grid line `column`: from the
 * line to the end in the first half, from the start to the line in the second,
 * so a label beside it always has half the track to wrap in.
 */
function placed(column: number, kind: MarkerKind) {
  const before = column >= COLUMNS / 2;
  return {
    start: before ? 'c0' : line(column),
    end: before ? line(column) : 'last',
    edge: `${kind}${before ? 'End' : 'Start'}` as const,
    before,
  } as const;
}

/** The marker lines through one row; decorative, as the axis labels say what they are. */
function MarkerLines({ markers }: { readonly markers: readonly Marker[] }) {
  return markers.map((marker) => {
    const { start, end, edge } = placed(marker.column, marker.kind);
    return (
      <Box
        key={marker.kind}
        aria-hidden
        xcss={cx(styles.mark, START[start], END[end], lines[edge])}
      />
    );
  });
}

/** One row of the timeline: a label, then the track with the marker lines and its content. */
export function TimelineRow(props: {
  readonly markers: readonly Marker[];
  readonly label?: ReactNode;
  readonly ghost?: boolean;
  readonly children?: ReactNode;
}) {
  return (
    <Box xcss={styles.row}>
      <Box xcss={styles.cell}>{props.label}</Box>
      <Box xcss={cx(styles.track, props.ghost === true && styles.trackGhost)}>
        <MarkerLines markers={props.markers} />
        {props.children}
      </Box>
    </Box>
  );
}

/** The label of one marker on the axis, beside its line. */
export function AxisLabel({ marker, zone }: { readonly marker: Marker; readonly zone: string }) {
  const { start, end, before } = placed(marker.column, marker.kind);
  return (
    <Box xcss={cx(styles.label, START[start], END[end], before && styles.labelEnd)}>
      <Box xcss={styles.text}>
        <Text as="p" size="small" color="color.text.subtle">
          {T.markerAt(T.marker[marker.kind], formatDual(marker.at, zone))}
        </Text>
      </Box>
    </Box>
  );
}

/** Text across the whole track, at its end, such as where the range ends. */
export function TrackText({
  children,
  end,
}: {
  readonly children: ReactNode;
  readonly end?: boolean;
}) {
  return (
    <Box xcss={cx(styles.label, styles.across, end === true && styles.labelEnd)}>
      <Box xcss={styles.text}>
        <Text as="p" size="small" color="color.text.subtle">
          {children}
        </Text>
      </Box>
    </Box>
  );
}

/** A bar from its anchor to its due time, in its state's colour, that moves to its row. */
export function TimelineBar(props: {
  readonly bar: Bar;
  readonly ghost: boolean;
  readonly onSelect: (key: string) => void;
}) {
  const { bar } = props;
  return (
    <>
      <Pressable
        xcss={cx(styles.bar, START[line(bar.from)], END[line(bar.to)])}
        aria-label={bar.accessibleName}
        onClick={() => {
          props.onSelect(bar.key);
        }}
      >
        <StateFill state={bar.state} />
      </Pressable>
      {props.ghost && bar.ghost && (
        <Box
          aria-hidden
          testId="timeline-ghost"
          xcss={cx(styles.ghost, START[line(bar.ghost.from)], END[line(bar.ghost.to)])}
        />
      )}
    </>
  );
}
