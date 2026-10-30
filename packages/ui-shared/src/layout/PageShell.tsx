import { cssMap } from '@atlaskit/css';
import Heading from '@atlaskit/heading';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import { Suspense, type ReactNode } from 'react';
import { COPY } from '../copy';
import { LoadingSkeleton } from '../states/LoadingSkeleton';
import { ErrorBoundary } from './ErrorBoundary';

export type Density = 'compact' | 'comfortable';

export interface PageShellProps {
  /** Omit on surfaces where Jira already shows a title (the issue panel). */
  readonly title?: string;
  readonly actions?: ReactNode;
  /** `compact` for panels (DESIGN.md §2), `comfortable` for full pages. */
  readonly density: Density;
  readonly children: ReactNode;
}

const GAP = { compact: 'space.150', comfortable: 'space.300' } as const;

// Panels sit inside Jira's own padding; full pages bring their own.
const frame = cssMap({
  compact: { paddingBlock: token('space.0'), paddingInline: token('space.0') },
  comfortable: { paddingBlock: token('space.300'), paddingInline: token('space.300') },
});

/**
 * The frame every Clockwork surface renders in: header, content guarded by an
 * error boundary and a loading fallback, and the disclaimer footer.
 */
export function PageShell({ title, actions, density, children }: PageShellProps) {
  return (
    <Box xcss={frame[density]}>
      <Stack space={GAP[density]}>
        {(title !== undefined || actions !== undefined) && (
          <Inline space="space.100" spread="space-between" alignBlock="center" shouldWrap>
            {title !== undefined && (
              <Heading
                size={density === 'compact' ? 'xsmall' : 'large'}
                as={density === 'compact' ? 'h2' : 'h1'}
              >
                {title}
              </Heading>
            )}
            {actions !== undefined && (
              <Inline space="space.100" shouldWrap>
                {actions}
              </Inline>
            )}
          </Inline>
        )}
        <ErrorBoundary>
          <Suspense fallback={<LoadingSkeleton />}>{children}</Suspense>
        </ErrorBoundary>
        <Text as="p" size="small" color="color.text.subtlest">
          {COPY.disclaimer}
        </Text>
      </Stack>
    </Box>
  );
}
