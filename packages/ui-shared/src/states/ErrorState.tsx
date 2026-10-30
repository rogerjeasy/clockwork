import SectionMessage, { SectionMessageAction } from '@atlaskit/section-message';
import { Stack, Text } from '@atlaskit/primitives/compiled';
import type { ErrorBody } from '@clockwork/shared';
import { COPY } from '../copy';

/** A user-safe error with a retry and the request id support needs to trace it. */
export function ErrorState({ error, onRetry }: { error: ErrorBody; onRetry?: () => void }) {
  const actions =
    error.retryable && onRetry !== undefined ? (
      <SectionMessageAction onClick={onRetry}>{COPY.retry}</SectionMessageAction>
    ) : undefined;
  return (
    <SectionMessage
      appearance="error"
      title={COPY.error.title}
      headingLevel="h3"
      {...(actions && { actions })}
    >
      <Stack space="space.050">
        <Text as="p">{error.message}</Text>
        {/* subtle, not subtlest: subtlest fails WCAG contrast on the error background. */}
        <Text as="p" size="small" color="color.text.subtle">
          {COPY.reference}: {error.requestId}
        </Text>
      </Stack>
    </SectionMessage>
  );
}
