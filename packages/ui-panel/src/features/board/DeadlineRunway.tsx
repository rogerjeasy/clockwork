import { cssMap } from '@atlaskit/css';
import { Anchor, Box, Inline, Pressable, Show, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import { formatDual } from '@clockwork/shared/time';
import {
  countdownText,
  formatSpan,
  STATE_PRESENTATION,
  TONE_ICON_COLOR,
} from '@clockwork/ui-shared';
import { PANEL_COPY } from '../../copy';
import { rowId, titleOf } from './format';
import { isFirm, type Row } from './model';

const HOUR = 3_600_000;
// The smallest range that holds every running deadline (design §9.3).
const LONGEST = 30 * 24 * HOUR;
const RANGES = [24 * HOUR, 72 * HOUR, LONGEST] as const;
const BUCKETS = 12;
const LIST_ID = 'cw-clock-list';

const styles = cssMap({
  track: {
    display: 'grid',
    gridTemplateColumns: 'repeat(12, minmax(0, 1fr))',
    columnGap: token('space.025'),
    minWidth: '0',
  },
  bucket: {
    minWidth: '0',
    minHeight: '2rem',
    paddingBlock: token('space.050'),
    borderBlockEndWidth: token('border.width.selected'),
    borderBlockEndStyle: 'solid',
    borderBlockEndColor: token('color.border'),
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: token('space.025'),
  },
  marker: {
    // A 24 × 24 target, the WCAG 2.2 AA minimum.
    width: '1.5rem',
    height: '1.5rem',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: token('radius.full'),
    backgroundColor: token('color.background.neutral.subtle'),
    '&:hover': { backgroundColor: token('color.background.neutral.subtle.hovered') },
  },
  text: { minWidth: '0', overflowWrap: 'anywhere' },
  skip: { minWidth: '0' },
});

/** The bucket a deadline falls in; overdue ones sit at "now", far ones at the end. */
export function bucketOf(dueMs: number, now: number, range: number): number {
  const share = (dueMs - now) / range;
  return Math.min(BUCKETS - 1, Math.max(0, Math.floor(share * BUCKETS)));
}

/** The smallest range that holds the latest running deadline (capped at 30 days). */
export function rangeFor(dues: readonly number[], now: number): number {
  const latest = Math.max(...dues) - now;
  return RANGES.find((range) => latest <= range) ?? LONGEST;
}

function focusRow(key: string) {
  document.getElementById(rowId(key))?.focus();
}

/**
 * Every running deadline against "now" in one line (design §9.3), so DORA in
 * hours, NIS2 tomorrow and GDPR in days read at a glance. The clock list below
 * carries the same information, so the track is skippable.
 */
export function DeadlineRunway(props: { rows: readonly Row[]; now: number; zone: string }) {
  const { now, zone } = props;
  // Provisional backstops stay off the runway: it shows clocks a decision
  // started, so it never opens as a row of bare markers over empty space.
  const running = props.rows.filter((row): row is Row & { obligation: { dueAt: string } } =>
    isFirm(row),
  );
  if (running.length < 2) return null;
  const range = rangeFor(
    running.map((row) => Date.parse(row.obligation.dueAt)),
    now,
  );
  const buckets = Array.from({ length: BUCKETS }, (_, index) =>
    running.filter((row) => bucketOf(Date.parse(row.obligation.dueAt), now, range) === index),
  );
  const soonest = running
    .toSorted((a, b) => Date.parse(a.obligation.dueAt) - Date.parse(b.obligation.dueAt))
    .slice(0, 3);
  return (
    <Box as="section" aria-label={PANEL_COPY.runway.label}>
      <Stack space="space.075">
        <Inline space="space.100" spread="space-between" shouldWrap>
          <Text as="p" size="small" weight="medium">
            {PANEL_COPY.runway.label}
          </Text>
          <Box xcss={styles.skip}>
            <Text as="p" size="small">
              <Anchor href={`#${LIST_ID}`}>{PANEL_COPY.runway.skip}</Anchor>
            </Text>
          </Box>
        </Inline>
        <Show above="xs">
          <Stack space="space.050">
            <Box xcss={styles.track}>
              {buckets.map((rows, index) => (
                <Box key={index} xcss={styles.bucket}>
                  {rows.map((row) => {
                    const { Icon, tone } = STATE_PRESENTATION[row.state];
                    return (
                      <Pressable
                        key={row.obligation.key}
                        xcss={styles.marker}
                        onClick={() => {
                          focusRow(row.obligation.key);
                        }}
                        aria-label={PANEL_COPY.runway.marker(
                          titleOf(row.obligation),
                          formatDual(row.obligation.dueAt, zone),
                        )}
                      >
                        <Icon label="" color={TONE_ICON_COLOR[tone]} size="small" />
                      </Pressable>
                    );
                  })}
                </Box>
              ))}
            </Box>
            <Inline space="space.100" spread="space-between">
              <Text as="span" size="small" color="color.text.subtle">
                {PANEL_COPY.runway.now}
              </Text>
              <Text as="span" size="small" color="color.text.subtle">
                +{formatSpan(range)}
              </Text>
            </Inline>
          </Stack>
        </Show>
        <Stack space="space.025">
          {soonest.map((row) => (
            <Box key={row.obligation.key} xcss={styles.text}>
              <Text as="p" size="small">
                {titleOf(row.obligation)} ·{' '}
                {countdownText({
                  dueAt: row.obligation.dueAt,
                  timing: row.timing ?? 'running',
                  now,
                })}
              </Text>
            </Box>
          ))}
        </Stack>
      </Stack>
    </Box>
  );
}

export { LIST_ID };
