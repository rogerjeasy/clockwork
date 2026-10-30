import Skeleton from '@atlaskit/skeleton';
import { Box, Stack } from '@atlaskit/primitives/compiled';
import { COPY } from '../copy';

const WIDTHS = ['100%', '72%', '86%', '60%'] as const;

/** Placeholder rows shaped like text, announced once to screen readers. */
export function LoadingSkeleton({ lines = 2 }: { lines?: 1 | 2 | 3 | 4 }) {
  return (
    <Box role="status" aria-label={COPY.loading} aria-busy>
      <Stack space="space.100">
        {WIDTHS.slice(0, lines).map((width) => (
          <Skeleton key={width} width={width} height="1rem" isShimmering />
        ))}
      </Stack>
    </Box>
  );
}
