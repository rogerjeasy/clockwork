import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import type { WallView } from '@clockwork/shared';
import {
  DegradedBanner,
  EmptyState,
  LoadingSkeleton,
  PageShell,
  QueryBoundary,
  Timestamp,
} from '@clockwork/ui-shared';
import { useState, type ReactNode } from 'react';
import { PAGES_COPY } from '../copy';
import { OpenSetup } from './OpenSetup';
import { useWall } from './useWall';

const C = PAGES_COPY;

const styles = cssMap({
  // The label stays one word on one line; the time beside it wraps instead.
  label: { whiteSpace: 'nowrap' },
  stamp: { minWidth: '0' },
});

/**
 * What both pages share: the shell, loading, error and no-access states, the
 * not-configured state, the degraded banners and a Refresh action.
 */
export function PageFrame(props: {
  readonly title: (view: WallView | null) => string;
  readonly children: (view: WallView) => ReactNode;
  /** True when the page shows its own not-configured state (the project page keeps its readiness card). */
  readonly handlesNotConfigured?: boolean;
}) {
  const live = useWall();
  const [refreshing, setRefreshing] = useState(false);
  const { view } = live;
  // On a narrow page the time drops below the title and Refresh below the time,
  // so neither squeezes the label into broken syllables.
  const actions = view && (
    <Inline space="space.100" alignBlock="center" shouldWrap>
      <Box xcss={styles.stamp}>
        <Inline space="space.075" alignBlock="baseline" shouldWrap>
          <Box as="span" xcss={styles.label}>
            <Text as="span" size="small" color="color.text.subtlest">
              {C.updated}
            </Text>
          </Box>
          <Timestamp at={view.generatedAt} />
        </Inline>
      </Box>
      <Button
        isLoading={refreshing}
        onClick={() => {
          setRefreshing(true);
          void live.refresh().finally(() => {
            setRefreshing(false);
          });
        }}
      >
        {C.refresh}
      </Button>
    </Inline>
  );
  return (
    <PageShell title={props.title(view)} density="comfortable" actions={actions}>
      <QueryBoundary query={live.query} loading={<LoadingSkeleton lines={4} />}>
        {() =>
          view && (
            <Stack space="space.200">
              {view.truncated && (
                <DegradedBanner
                  title={C.truncated.title}
                  body={
                    view.project === null
                      ? `${C.truncated.body(view.limit)} ${C.truncated.projectHint}`
                      : C.truncated.body(view.limit)
                  }
                />
              )}
              {view.degraded.includes('people') && <DegradedBanner {...C.namesUnavailable} />}
              {view.profile === 'missing' && props.handlesNotConfigured !== true ? (
                <EmptyState {...C.notConfigured} action={<OpenSetup />} />
              ) : (
                props.children(view)
              )}
            </Stack>
          )
        }
      </QueryBoundary>
    </PageShell>
  );
}
