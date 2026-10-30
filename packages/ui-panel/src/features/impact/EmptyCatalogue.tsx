import Button from '@atlaskit/button/new';
import { Stack } from '@atlaskit/primitives/compiled';
import type { ImpactView } from '@clockwork/shared';
import { EmptyState, ErrorState, useMutation } from '@clockwork/ui-shared';
import { useState } from 'react';
import { IMPACT_COPY, PANEL_COPY } from '../../copy';

const E = IMPACT_COPY.empty;

/** The site has not described its services and customers: offer the demo to those allowed. */
export function EmptyCatalogue(props: {
  readonly view: ImpactView;
  readonly onLoaded: (view: ImpactView, notice: string) => void;
}) {
  const { run, pending, error } = useMutation('v1.impact.loadDemo');
  // One key per visit, so a retry after a network failure cannot load twice.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const allowed = props.view.access.canLoadDemo;
  async function loadDemo() {
    const envelope = await run({ idempotencyKey });
    if (!envelope.ok) return;
    const { seed, ...view } = envelope.data;
    props.onLoaded(view, PANEL_COPY.done.demo[seed.organizations]);
  }
  return (
    <Stack space="space.150">
      <EmptyState
        title={E.catalogueTitle}
        description={allowed ? E.catalogueAdmin : E.catalogueOther}
        action={
          allowed ? (
            <Button appearance="primary" onClick={() => void loadDemo()} isLoading={pending}>
              {PANEL_COPY.demo.load}
            </Button>
          ) : undefined
        }
      />
      {error && <ErrorState error={error} />}
    </Stack>
  );
}
