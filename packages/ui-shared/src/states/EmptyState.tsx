import { Stack, Text } from '@atlaskit/primitives/compiled';
import type { ReactNode } from 'react';

/** Says there is nothing here yet and, when there is one, what to do next. */
export function EmptyState(props: { title: string; description?: string; action?: ReactNode }) {
  return (
    <Stack space="space.075">
      <Text as="p" weight="medium">
        {props.title}
      </Text>
      {props.description !== undefined && (
        <Text as="p" color="color.text.subtle">
          {props.description}
        </Text>
      )}
      {props.action}
    </Stack>
  );
}
