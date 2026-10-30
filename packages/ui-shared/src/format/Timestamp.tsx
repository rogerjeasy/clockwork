import { Inline, Text } from '@atlaskit/primitives/compiled';
import { formatDual, formatRelative } from '@clockwork/shared/time';
import { useNow } from '../api/useNow';
import { usePlatformContext } from '../platform/PlatformProvider';

/** An instant in the user's zone with UTC alongside, and the relative time next to it (DESIGN.md §7). */
export function Timestamp({ at }: { at: string }) {
  const { timezone } = usePlatformContext();
  const now = new Date(useNow()).toISOString();
  return (
    <Inline space="space.075" alignBlock="baseline" shouldWrap>
      <Text as="span">
        <time dateTime={at}>{formatDual(at, timezone)}</time>
      </Text>
      <Text as="span" size="small" color="color.text.subtlest">
        {formatRelative(at, now)}
      </Text>
    </Inline>
  );
}
