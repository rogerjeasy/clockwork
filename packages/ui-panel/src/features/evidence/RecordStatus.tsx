import Button from '@atlaskit/button/new';
import Link from '@atlaskit/link';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import SectionMessage from '@atlaskit/section-message';
import type { RecordStatusView } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import { useClient, usePlatformContext } from '@clockwork/ui-shared';
import { useState } from 'react';
import { EVIDENCE_TAB_COPY } from '../../copy';

const R = EVIDENCE_TAB_COPY.record;

/** "Update now" (F7 C8): queues the record without new evidence, as when an update was missed. */
function UpdateNow() {
  const client = useClient();
  const [state, setState] = useState<{ busy: boolean; done: boolean; error: string | null }>({
    busy: false,
    done: false,
    error: null,
  });
  return (
    <Stack space="space.050">
      <Box>
        <Button
          spacing="compact"
          isLoading={state.busy}
          onClick={() => {
            setState({ busy: true, done: false, error: null });
            void client.invoke('v1.evidence.syncRecord', {}).then((envelope) => {
              setState({
                busy: false,
                done: envelope.ok,
                error: envelope.ok ? null : envelope.error.message,
              });
            });
          }}
        >
          {R.update}
        </Button>
      </Box>
      {/* Live regions stay mounted, so a screen reader hears what appears in them. */}
      <Box role="status">
        {state.done && (
          <Text as="p" size="small">
            {R.queued}
          </Text>
        )}
      </Box>
      <Box role="alert">
        {state.error !== null && (
          <Text as="p" size="small" color="color.text.danger">
            {state.error}
          </Text>
        )}
      </Box>
    </Stack>
  );
}

/** "Open Confluence record" (S8, F7 C6, C7): the auditors' copy of this record, and where it stands. */
export function RecordStatus(props: { readonly record: RecordStatusView }) {
  const { timezone } = usePlatformContext();
  const { record } = props;
  if (record.status === 'restricted') {
    return (
      <Text as="p" size="small" color="color.text.subtle">
        {R.restricted}
      </Text>
    );
  }
  if (record.status === 'not_connected') {
    return (
      <SectionMessage appearance="information" title={R.notConnectedTitle} headingLevel="h3">
        <Text as="p">{R.notConnected}</Text>
      </SectionMessage>
    );
  }
  return (
    <Stack space="space.050">
      <Inline space="space.150" alignBlock="center" shouldWrap>
        {record.url !== null && (
          <Link href={record.url} target="_blank">
            {R.open}
          </Link>
        )}
        <Text as="p" size="small" color="color.text.subtle">
          {record.status === 'ready' && record.syncedAt !== null
            ? R.ready(formatDual(record.syncedAt, timezone))
            : R.pending}
        </Text>
      </Inline>
      <UpdateNow />
    </Stack>
  );
}
