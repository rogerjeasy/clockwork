import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import Heading from '@atlaskit/heading';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import type { PortfolioView } from '@clockwork/shared';
import { formatSpan, SegmentBar, shareSegments, type Tone } from '@clockwork/ui-shared';
import type { ReactNode } from 'react';
import { PORTFOLIO_COPY } from '../../copy';
import type { FigureId } from './model';

const C = PORTFOLIO_COPY;

const styles = cssMap({
  // One tile per row on a phone, two from xs (480 px), three from md (1024 px).
  tiles: {
    display: 'grid',
    gap: token('space.200'),
    gridTemplateColumns: 'minmax(0, 1fr)',
    // ADS `media.above.xs` and `media.above.md`, written out: lint allows no computed keys.
    '@media (min-width: 30rem)': { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' },
    '@media (min-width: 64rem)': { gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' },
  },
  tile: {
    paddingBlock: token('space.200'),
    paddingInline: token('space.200'),
    borderRadius: token('radius.medium'),
    borderWidth: token('border.width'),
    borderStyle: 'solid',
    borderColor: token('color.border'),
    minWidth: '0',
    overflowWrap: 'anywhere',
  },
  // Figures use tabular numerals so columns of digits line up (DESIGN.md §7).
  value: { fontVariantNumeric: 'tabular-nums' },
  meter: { flexGrow: 1, minWidth: '0' },
  // The regimes lay out as the tiles do; the list keeps its semantics.
  list: {
    display: 'grid',
    gap: token('space.150'),
    gridTemplateColumns: 'minmax(0, 1fr)',
    '@media (min-width: 30rem)': { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' },
    '@media (min-width: 64rem)': { gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' },
    paddingInlineStart: token('space.0'),
    marginBlock: token('space.0'),
    listStyle: 'none',
  },
});

export interface DrillProps {
  readonly selected: FigureId | null;
  readonly onSelect: (id: FigureId | null) => void;
}

/** Lists the incidents behind a figure; pressed while the table shows them. */
function Drill(props: DrillProps & { id: FigureId; count: number }) {
  if (props.count === 0) return null;
  const pressed = props.selected === props.id;
  return (
    <Box>
      <Button
        spacing="compact"
        isSelected={pressed}
        aria-pressed={pressed}
        // The figure's name joins the visible text, so each button is told apart.
        aria-describedby={`portfolio-${props.id}`}
        onClick={() => {
          props.onSelect(pressed ? null : props.id);
        }}
      >
        {C.show(props.count)}
      </Button>
    </Box>
  );
}

function Tile(props: { id: string; label: string; value: string; children: ReactNode }) {
  return (
    <Box xcss={styles.tile}>
      <Stack space="space.100">
        <Heading size="xxsmall" as="h3" id={`portfolio-${props.id}`}>
          {props.label}
        </Heading>
        <Box xcss={styles.value}>
          <Text as="p" size="large" weight="bold">
            {props.value}
          </Text>
        </Box>
        {props.children}
      </Stack>
    </Box>
  );
}

function Detail({ children }: { children: string }) {
  return (
    <Text as="p" size="small" color="color.text.subtle">
      {children}
    </Text>
  );
}

const span = (ms: number | null) => (ms === null ? C.none : formatSpan(ms));

/** A share of the whole as ten segments, with its count in words beside it. */
function Meter(props: { count: number; of: number; tone: Tone; text: string }) {
  return (
    <Inline space="space.100" alignBlock="center">
      <Box xcss={styles.meter}>
        <SegmentBar filled={shareSegments(props.count, props.of)} tone={props.tone} />
      </Box>
      <Box xcss={styles.value}>
        <Text as="span" size="small">
          {props.text}
        </Text>
      </Box>
    </Inline>
  );
}

function Deadlines({ view, drill }: { view: PortfolioView; drill: DrillProps }) {
  const { onTime, late, overdue } = view.figures.deadlines;
  const all = onTime.count + late.count + overdue.count;
  const rows = [
    { id: 'onTime', label: C.tiles.deadlines.onTime, tally: onTime, tone: 'success' },
    { id: 'late', label: C.tiles.deadlines.late, tally: late, tone: 'warning' },
    { id: 'overdue', label: C.tiles.deadlines.overdue, tally: overdue, tone: 'danger' },
  ] as const;
  return (
    <Tile
      id="deadlines"
      label={C.tiles.deadlines.label}
      value={all === 0 ? C.none : C.tiles.deadlines.value(onTime.count, all)}
    >
      {rows.map((row) => (
        <Stack key={row.id} space="space.050">
          <Text as="p" size="small" id={`portfolio-${row.id}`}>
            {row.label}
          </Text>
          <Meter count={row.tally.count} of={all} tone={row.tone} text={String(row.tally.count)} />
          <Drill {...drill} id={row.id} count={row.tally.issueKeys.length} />
        </Stack>
      ))}
      <Detail>{C.tiles.deadlines.detail}</Detail>
    </Tile>
  );
}

/** The stat tiles (F11): each figure, how it is measured, and the incidents behind it. */
export function Figures({ view, drill }: { view: PortfolioView; drill: DrillProps }) {
  const f = view.figures;
  const T = C.tiles;
  const notice = f.firstNotification;
  const margin =
    notice.medianMarginMs === null
      ? null
      : C.margin(formatSpan(notice.medianMarginMs), notice.medianMarginMs < 0);
  const approval = f.approvalLatency;
  return (
    <Box xcss={styles.tiles}>
      <Tile
        id="open"
        label={T.open.label}
        value={T.open.value(f.withOpenObligations.count, f.incidents.count)}
      >
        <Detail>{T.open.detail}</Detail>
        <Drill {...drill} id="open" count={f.withOpenObligations.count} />
      </Tile>
      <Tile id="classified" label={T.classify.label} value={span(f.timeToClassify.medianMs)}>
        <Detail>
          {f.timeToClassify.count === 0
            ? T.classify.none
            : T.classify.detail(f.timeToClassify.count, span(f.timeToClassify.longestMs))}
        </Detail>
        <Drill {...drill} id="classified" count={f.timeToClassify.count} />
      </Tile>
      <Tile
        id="notified"
        label={T.firstNotice.label}
        value={notice.count === 0 ? C.none : T.firstNotice.value(notice.onTime, notice.count)}
      >
        <Detail>
          {notice.count === 0
            ? T.firstNotice.none
            : T.firstNotice.detail(span(notice.medianAfterAwarenessMs), margin)}
        </Detail>
        <Drill {...drill} id="notified" count={notice.count} />
      </Tile>
      <Deadlines view={view} drill={drill} />
      <Tile id="approvals" label={T.approval.label} value={span(approval.medianMs)}>
        <Detail>
          {approval.count > 0
            ? T.approval.detail(approval.count, span(approval.longestMs), approval.pending)
            : approval.pending > 0
              ? T.approval.pendingOnly(approval.pending)
              : T.approval.none}
        </Detail>
        <Drill {...drill} id="approvals" count={approval.issueKeys.length} />
      </Tile>
      <Tile id="unapproved" label={T.unapproved.label} value={String(f.unapprovedFilings.count)}>
        <Detail>{T.unapproved.detail}</Detail>
        <Drill {...drill} id="unapproved" count={f.unapprovedFilings.issueKeys.length} />
      </Tile>
    </Box>
  );
}

/** The regimes most triggered, as bar meters against the incidents counted. */
export function Regimes({ view, drill }: { view: PortfolioView; drill: DrillProps }) {
  const of = view.figures.incidents.count;
  return (
    <Stack space="space.150">
      <Heading size="small" as="h2">
        {C.regimes.title}
      </Heading>
      {view.figures.regimes.length === 0 ? (
        <Text as="p" color="color.text.subtle">
          {C.regimes.none}
        </Text>
      ) : (
        <Box as="ul" xcss={styles.list}>
          {view.figures.regimes.map((regime) => (
            <Box as="li" key={regime.id} xcss={styles.tile}>
              <Stack space="space.075">
                <Text as="p" weight="medium" id={`portfolio-regime:${regime.id}`}>
                  {regime.shortName}
                </Text>
                <Meter
                  count={regime.count}
                  of={of}
                  tone="information"
                  text={C.regimes.meter(regime.shortName, regime.count, of)}
                />
                <Drill {...drill} id={`regime:${regime.id}`} count={regime.count} />
              </Stack>
            </Box>
          ))}
        </Box>
      )}
    </Stack>
  );
}
