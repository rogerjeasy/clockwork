import { cssMap } from '@atlaskit/css';
import Heading from '@atlaskit/heading';
import { Box, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import { formatDual } from '@clockwork/shared/time';
import { Card, QueryBoundary, usePlatformContext, useQuery } from '@clockwork/ui-shared';
import { CATALOGUE_COPY } from '../../copy';

const C = CATALOGUE_COPY.historyList;
// A first version lists every item; past this many, the rest are counted.
const SHOWN = 8;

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

/** Every saved version of the catalogue: who, when and what changed (F1.2 C9). */
export function CatalogueHistory() {
  const { timezone } = usePlatformContext();
  const query = useQuery('v1.catalogue.history', {});
  return (
    <Card label={CATALOGUE_COPY.history}>
      <Stack space="space.150">
        <Heading size="xsmall" as="h2">
          {CATALOGUE_COPY.history}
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
                    CATALOGUE_COPY.someone;
                  const extra = entry.changes.length - SHOWN;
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
                        <Box as="ul" xcss={styles.changes}>
                          {entry.changes.slice(0, SHOWN).map((change) => (
                            <Box as="li" key={`${change.item}:${change.id}`}>
                              <Text as="span" size="small">
                                {C.change[change.kind](C.items[change.item], change.name)}
                              </Text>
                            </Box>
                          ))}
                          {extra > 0 && (
                            <Box as="li">
                              <Text as="span" size="small">
                                {C.more(extra)}
                              </Text>
                            </Box>
                          )}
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
