import { Checkbox } from '@atlaskit/checkbox';
import { cssMap } from '@atlaskit/css';
import { Anchor, Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import type { AwarenessView, Board } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import { Fragment, useState } from 'react';
import { PANEL_COPY, TIMELINE_COPY } from '../../copy';
import { LIST_ID } from './DeadlineRunway';
import { byEntity, type Row } from './model';
import { firstDecision, ghostsFrom, timelineModel, type Bar } from './timeline';
import { AxisLabel, TimelineBar, TimelineRow, TrackText } from './TimelineRows';

const T = TIMELINE_COPY;

const styles = cssMap({
  root: { minWidth: '0' },
  lane: { minWidth: '0', overflowWrap: 'anywhere' },
});

/** A bar's label: what it is, whether it runs past the range, and its ghost's due time. */
function BarLabel(props: { readonly bar: Bar; readonly ghost: boolean; readonly zone: string }) {
  const { bar } = props;
  return (
    <Stack space="space.025">
      <Text as="p" size="small">
        {bar.label}
        {bar.later && ` · ${T.later}`}
        {bar.earlier && ` · ${T.earlier}`}
      </Text>
      {props.ghost && bar.ghost && (
        <Text as="p" size="small" color="color.text.subtle">
          {T.ghostDue(formatDual(bar.ghost.dueAt, props.zone))}
        </Text>
      )}
    </Stack>
  );
}

export interface ObligationTimelineProps {
  readonly board: Board;
  readonly rows: readonly Row[];
  readonly now: number;
  readonly zone: string;
  /** The awareness review, once read; its earlier sign draws the ghost deadlines. */
  readonly awareness: AwarenessView | null;
  /** Moves to the obligation's row in the list. */
  readonly onSelect: (key: string) => void;
}

/**
 * Every deadline of the incident on one time axis (spec D6): a lane per legal
 * entity, a bar per obligation from its anchor to its deadline, and the
 * awareness, first decision and now markers. The list below carries the same
 * information, so the timeline is skippable.
 */
export function ObligationTimeline(props: ObligationTimelineProps) {
  const { board, zone } = props;
  const [showGhosts, setShowGhosts] = useState(false);
  const ghosts = ghostsFrom(props.awareness);
  const model = timelineModel({
    groups: byEntity(board, props.rows),
    awarenessAt: board.awareness.at,
    decidedAt: firstDecision(board),
    now: props.now,
    ghosts,
    zone,
  });
  if (model.lanes.every((lane) => lane.bars.length === 0)) return null;
  const ghost = showGhosts && ghosts !== null;
  const markers = model.markers.filter((marker) => ghost || marker.kind !== 'sign');
  // One entity needs no lane label: every bar is its own.
  const labelled = model.lanes.length > 1;
  return (
    <Box as="section" aria-label={T.label} xcss={styles.root}>
      <Stack space="space.100">
        <Inline space="space.200" spread="space-between" alignBlock="center" shouldWrap>
          <Text as="p" size="small" weight="medium">
            {T.label}
          </Text>
          <Inline space="space.200" alignBlock="center" shouldWrap>
            {ghosts && (
              <Checkbox
                label={T.ghostToggle}
                isChecked={showGhosts}
                onChange={(event) => {
                  setShowGhosts(event.currentTarget.checked);
                }}
              />
            )}
            <Text as="p" size="small">
              <Anchor href={`#${LIST_ID}`}>{PANEL_COPY.runway.skip}</Anchor>
            </Text>
          </Inline>
        </Inline>
        <Box>
          {markers.map((marker) => (
            <TimelineRow key={marker.kind} markers={markers}>
              <AxisLabel marker={marker} zone={zone} />
            </TimelineRow>
          ))}
          {model.lanes.map((lane) => (
            <Fragment key={lane.entityId ?? 'none'}>
              {labelled && (
                <TimelineRow
                  markers={markers}
                  label={
                    <Box xcss={styles.lane}>
                      <Text as="p" size="small" weight="bold">
                        {lane.entityName ?? PANEL_COPY.entity.unassigned}
                      </Text>
                    </Box>
                  }
                />
              )}
              {lane.bars.length === 0 && (
                <TimelineRow markers={markers}>
                  <TrackText>{T.noDeadline}</TrackText>
                </TimelineRow>
              )}
              {lane.bars.map((bar) => (
                <TimelineRow
                  key={bar.key}
                  markers={markers}
                  ghost={ghost && bar.ghost !== null}
                  label={<BarLabel bar={bar} ghost={ghost} zone={zone} />}
                >
                  <TimelineBar bar={bar} ghost={ghost} onSelect={props.onSelect} />
                </TimelineRow>
              ))}
            </Fragment>
          ))}
          <TimelineRow markers={markers}>
            {model.startClipped && (
              <TrackText>{T.start(formatDual(model.startAt, zone))}</TrackText>
            )}
            <TrackText end>{T.end(formatDual(model.endAt, zone))}</TrackText>
          </TimelineRow>
        </Box>
      </Stack>
    </Box>
  );
}
