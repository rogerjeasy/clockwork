import { Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import type { IncidentSummary as Summary } from '@clockwork/shared';
import { EmptyState, SourceChip, Timestamp } from '@clockwork/ui-shared';
import { PANEL_COPY } from '../../copy';

/** The awareness anchor and, until clocks exist, the empty state. */
export function IncidentSummary({ summary }: { summary: Summary }) {
  return (
    <Stack space="space.200">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Text as="span" weight="medium">
          {PANEL_COPY.awareness}
        </Text>
        <Timestamp at={summary.awareness.at} />
        <SourceChip source={PANEL_COPY.awarenessSource[summary.awareness.source]} />
      </Inline>
      <EmptyState title={PANEL_COPY.empty.title} description={PANEL_COPY.empty.description} />
    </Stack>
  );
}
