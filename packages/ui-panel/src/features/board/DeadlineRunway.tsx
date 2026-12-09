import { cssMap } from '@atlaskit/css';
import { Anchor, Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { countdownText } from '@clockwork/ui-shared';
import { PANEL_COPY } from '../../copy';
import { titleOf } from './format';
import { isFirm, type Row } from './model';

const SHOWN = 3;
const LIST_ID = 'cw-clock-list';

const styles = cssMap({
  text: { minWidth: '0', overflowWrap: 'anywhere' },
  skip: { minWidth: '0' },
});

/**
 * The next deadlines, soonest first, where the panel is too narrow for the
 * timeline (below `xs`): DORA in hours, NIS2 tomorrow and GDPR in days read at
 * a glance. The clock list below carries the same information, so it is skippable.
 */
export function DeadlineRunway(props: { rows: readonly Row[]; now: number }) {
  const { now } = props;
  const running = props.rows.filter((row): row is Row & { obligation: { dueAt: string } } =>
    isFirm(row),
  );
  if (running.length < 2) return null;
  const soonest = running
    .toSorted((a, b) => Date.parse(a.obligation.dueAt) - Date.parse(b.obligation.dueAt))
    .slice(0, SHOWN);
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
