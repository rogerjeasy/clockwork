import { cssMap } from '@atlaskit/css';
import Heading from '@atlaskit/heading';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import { READINESS_ITEMS, type ReadinessItem, type WallView } from '@clockwork/shared';
import { Card, StatusIcon } from '@clockwork/ui-shared';
import { PAGES_COPY } from '../../copy';
import { OpenSetup } from '../OpenSetup';

const C = PAGES_COPY.readiness;

const styles = cssMap({
  // The list lays itself out: a wrapper between <ul> and <li> breaks list semantics.
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: token('space.100'),
    paddingInlineStart: token('space.0'),
    marginBlock: token('space.0'),
    listStyle: 'none',
  },
  text: { minWidth: '0', overflowWrap: 'anywhere' },
});

// Items a later version adds are skipped here until this page knows their words.
const isKnown = (entry: {
  item: string;
  ok: boolean;
}): entry is { item: ReadinessItem; ok: boolean } =>
  (READINESS_ITEMS as readonly string[]).includes(entry.item);

// What a Jira admin settles on Setup, where the Northwind demo loads both.
const SET_UP_ON_SETUP: ReadonlySet<ReadinessItem> = new Set(['profile', 'catalogue']);

/** What Clockwork can check about this project's setup (DESIGN.md S9, F4.4 D10). */
export function ReadinessCard({ view }: { view: WallView }) {
  const items = view.readiness.filter(isKnown);
  return (
    <Card label={C.title}>
      <Stack space="space.150">
        <Heading size="xsmall" as="h2">
          {C.title}
        </Heading>
        <Box as="ul" xcss={styles.list}>
          {items.map(({ item, ok }) => (
            <Box as="li" key={item}>
              <Inline space="space.100" alignBlock="start">
                <StatusIcon ok={ok} label={ok ? C.ok : C.missing} />
                <Box xcss={styles.text}>
                  <Text as="p" size="small">
                    {ok ? C.items[item].ok : C.items[item].missing}
                  </Text>
                </Box>
              </Inline>
            </Box>
          ))}
        </Box>
        {items.some(({ item, ok }) => !ok && SET_UP_ON_SETUP.has(item)) && (
          <Box>
            <OpenSetup />
          </Box>
        )}
      </Stack>
    </Card>
  );
}
