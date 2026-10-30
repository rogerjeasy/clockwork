import Button from '@atlaskit/button/new';
import { Stack } from '@atlaskit/primitives/compiled';
import type { Board } from '@clockwork/shared';
import { EmptyState, ErrorState, useMutation } from '@clockwork/ui-shared';
import { useState } from 'react';
import { PANEL_COPY } from '../../copy';

const S = PANEL_COPY.setup;

/** No entity profile yet: offer the demo profile to those allowed (design D7). */
export function SetupState(props: {
  board: Board;
  onUpdated: (board: Board, notice: string) => void;
}) {
  const { run, pending, error } = useMutation('v1.profile.useDemo');
  // One key per visit, so a retry after a network failure cannot load twice.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const allowed = props.board.access.can.useDemoProfile;
  async function loadDemo() {
    const envelope = await run({ idempotencyKey });
    if (envelope.ok) props.onUpdated(envelope.data, PANEL_COPY.done.profile);
  }
  return (
    <Stack space="space.150">
      <EmptyState
        title={S.title}
        description={allowed ? S.descriptionAdmin : S.descriptionOther}
        action={
          allowed ? (
            <Button appearance="primary" onClick={() => void loadDemo()} isLoading={pending}>
              {S.useDemo}
            </Button>
          ) : undefined
        }
      />
      {error && <ErrorState error={error} />}
    </Stack>
  );
}
