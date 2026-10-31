import { cssMap } from '@atlaskit/css';
import Heading from '@atlaskit/heading';
import { Box, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import { formatDual } from '@clockwork/shared/time';
import { Card, QueryBoundary, usePlatformContext, useQuery } from '@clockwork/ui-shared';
import { SETTINGS_COPY } from '../../copy';
import { changeText } from './ReviewPanel';

const C = SETTINGS_COPY.profile.historyList;

const styles = cssMap({
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: token('space.150'),
    paddingInlineStart: token('space.0'),
    marginBlock: token('space.0'),
    listStyle: 'none',
  },
  changes: { paddingInlineStart: token('space.200'), marginBlock: token('space.0') },
  text: { minWidth: '0', overflowWrap: 'anywhere' },
});

/** Every saved version of the profile: who, when, why and what changed (F1.1 P5). */
export function HistoryPanel() {
  const { timezone } = usePlatformContext();
  const query = useQuery('v1.profile.history', {});
  return (
    <Card label={C.title}>
      <Stack space="space.150">
        <Heading size="xsmall" as="h2">
          {C.title}
        </Heading>
        <QueryBoundary query={query}>
          {(history) =>
            history.entries.length === 0 ? (
              <Text as="p">{C.empty}</Text>
            ) : (
              <Box as="ol" xcss={styles.list}>
                {history.entries.map((entry) => {
                  const who =
                    history.people.find((p) => p.accountId === entry.by)?.displayName ??
                    SETTINGS_COPY.profile.someone;
                  return (
                    <Box as="li" key={entry.version} xcss={styles.text}>
                      <Stack space="space.050">
                        <Text as="p" weight="medium">
                          {entry.by === null ? C.legacy : C.version(entry.version)}
                        </Text>
                        {entry.by !== null && (
                          <Text as="p" size="small" color="color.text.subtle">
                            {C.by(who, formatDual(entry.at, timezone))}
                          </Text>
                        )}
                        {entry.reason !== null && (
                          <Text as="p" size="small">
                            {C.reason(entry.reason)}
                          </Text>
                        )}
                        <Box as="ul" xcss={styles.changes}>
                          {entry.changes.map((change) => (
                            <Box as="li" key={changeText(change)}>
                              <Text as="span" size="small">
                                {changeText(change)}
                              </Text>
                            </Box>
                          ))}
                        </Box>
                      </Stack>
                    </Box>
                  );
                })}
              </Box>
            )
          }
        </QueryBoundary>
      </Stack>
    </Card>
  );
}
