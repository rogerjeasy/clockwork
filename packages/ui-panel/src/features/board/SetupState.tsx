import Button from '@atlaskit/button/new';
import type { Board } from '@clockwork/shared';
import { Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import {
  EmptyState,
  ErrorState,
  GLOBAL_PAGE,
  GLOBAL_ROUTES,
  useClient,
  useMutation,
  usePlatform,
} from '@clockwork/ui-shared';
import { useState } from 'react';
import { PANEL_COPY } from '../../copy';

const S = PANEL_COPY.setup;

/**
 * No entity profile yet. A Jira admin loads the whole Northwind demo in one
 * click: profile, services, customers, contracts and this incident's links
 * (design D7, F3 D13), so every tab has something true to show.
 */
export function SetupState(props: {
  board: Board;
  onUpdated: (board: Board, notice: string) => void;
}) {
  const { run, pending, error } = useMutation('v1.impact.loadDemo');
  const client = useClient();
  const platform = usePlatform();
  // One key per visit, so a retry after a network failure cannot load twice.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const allowed = props.board.access.can.useDemoProfile;
  const [stale, setStale] = useState(false);
  async function loadDemo() {
    const envelope = await run({ idempotencyKey });
    if (!envelope.ok) return;
    // The demo answers with the impact; the board is read again to show its clocks.
    const board = await client.invoke('v1.clocks.getBoard', {});
    // The demo is loaded either way; the panel's poll shows the board soon.
    if (!board.ok) {
      setStale(true);
      return;
    }
    props.onUpdated(board.data, PANEL_COPY.done.demo[envelope.data.seed.organizations]);
  }
  return (
    <Stack space="space.150">
      <EmptyState
        title={S.title}
        description={allowed ? S.descriptionAdmin : S.descriptionOther}
        action={
          allowed ? (
            <Inline space="space.100" shouldWrap>
              <Button appearance="primary" onClick={() => void loadDemo()} isLoading={pending}>
                {PANEL_COPY.demo.load}
              </Button>
              <Button
                appearance="subtle"
                onClick={() => void platform.openPage(GLOBAL_PAGE, GLOBAL_ROUTES.setup)}
              >
                {S.openSetup}
              </Button>
            </Inline>
          ) : undefined
        }
      />
      {error && <ErrorState error={error} />}
      {stale && (
        <Text as="p" color="color.text.subtle">
          {S.loadedRefreshFailed}
        </Text>
      )}
    </Stack>
  );
}
