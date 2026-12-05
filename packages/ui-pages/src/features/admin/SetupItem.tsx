import { cssMap } from '@atlaskit/css';
import Heading from '@atlaskit/heading';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { Card, StatusIcon } from '@clockwork/ui-shared';
import type { ReactNode } from 'react';
import { SETTINGS_COPY } from '../../copy';

const C = SETTINGS_COPY.setup;

const styles = cssMap({
  text: { minWidth: '0', overflowWrap: 'anywhere' },
  grow: { flexGrow: 1, minWidth: '0' },
  // An action never widens its card: a button too long for a phone shrinks to the column.
  action: { minWidth: '0', maxWidth: '100%' },
});

/** One item of the setup checklist: its state, what it means, and where to fix it. */
export function Item(props: {
  readonly title: string;
  /** Absent for an item that informs rather than checks. */
  readonly ok?: boolean;
  readonly body: string;
  readonly action?: ReactNode;
}) {
  return (
    <Card label={props.title}>
      {/* The icon keeps its column; the text and the action stack beside it at every width. */}
      <Inline space="space.150" alignBlock="start">
        {props.ok !== undefined && (
          <StatusIcon ok={props.ok} label={props.ok ? C.status.ok : C.status.missing} />
        )}
        <Box xcss={styles.grow}>
          <Stack space="space.100">
            <Heading size="xsmall" as="h2">
              {props.title}
            </Heading>
            <Box xcss={styles.text}>
              <Text as="p">{props.body}</Text>
            </Box>
            {props.action !== undefined && <Box xcss={styles.action}>{props.action}</Box>}
          </Stack>
        </Box>
      </Inline>
    </Card>
  );
}
