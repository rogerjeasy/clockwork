import Heading from '@atlaskit/heading';
import { Box, Stack, Text } from '@atlaskit/primitives/compiled';
import { cssMap } from '@atlaskit/css';
import type { ImpactView } from '@clockwork/shared';
import { Card, usePlatformContext } from '@clockwork/ui-shared';
import { PANEL_COPY } from '../../copy';
import { summaryLines } from './model';

const styles = cssMap({ line: { minWidth: '0', overflowWrap: 'anywhere' } });

/**
 * The answer first: one sentence per fact group, each with where it came from
 * in full (DESIGN.md principle 4). Sources are text, not chips, so a long one
 * is never cut off.
 */
export function ImpactSummary({ view }: { readonly view: ImpactView }) {
  const { timezone: zone, locale } = usePlatformContext();
  return (
    <Box as="section" aria-labelledby="cw-impact-summary">
      <Card label={PANEL_COPY.impact.summary}>
        <Stack space="space.150">
          <Heading size="xsmall" as="h3" id="cw-impact-summary">
            {PANEL_COPY.impact.summary}
          </Heading>
          {summaryLines(view, { zone, locale }).map((line) => (
            <Stack key={line.key} space="space.025">
              <Box xcss={styles.line}>
                <Text as="p">{line.text}</Text>
              </Box>
              <Box xcss={styles.line}>
                <Text as="p" size="small" color="color.text.subtle">
                  {PANEL_COPY.impact.source.label(line.source)}
                </Text>
              </Box>
            </Stack>
          ))}
        </Stack>
      </Card>
    </Box>
  );
}
