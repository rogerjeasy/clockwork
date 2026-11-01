import Button from '@atlaskit/button/new';
import Link from '@atlaskit/link';
import { Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import type { RecordSiteView, SetupView } from '@clockwork/shared';
import { useMutation } from '@clockwork/ui-shared';
import { useState } from 'react';
import { SETTINGS_COPY } from '../../copy';
import { Item } from './SetupItem';

const R = SETTINGS_COPY.setup.record;

function summary(record: RecordSiteView): string {
  if (record.status === 'not_connected') return R.notConnected;
  if (record.space === null) return R.notCreated;
  const { key, managedAccess, readerGroups } = record.space;
  return managedAccess ? R.ready(key, readerGroups) : R.unmanaged(key);
}

/** The Confluence record on the Setup page (F7 C9, DESIGN.md S11 item 5). */
export function RecordCard(props: {
  readonly record: RecordSiteView;
  readonly onUpdated: (view: SetupView) => void;
}) {
  const { record } = props;
  const grant = useMutation('v1.record.grantAccess');
  const [granted, setGranted] = useState(false);
  const ok =
    record.status === 'ready' &&
    record.space?.managedAccess === true &&
    record.space.readerGroups > 0;
  return (
    <Item
      title={R.title}
      ok={ok}
      body={summary(record)}
      action={
        record.status === 'not_connected' ? undefined : (
          <Stack space="space.100">
            {record.projectRolesOnly && (
              <Text as="p" size="small">
                {R.projectRoles}
              </Text>
            )}
            <Inline space="space.150" alignBlock="center" shouldWrap>
              <Button
                isLoading={grant.pending}
                onClick={() => {
                  void grant.run({ idempotencyKey: crypto.randomUUID() }).then((envelope) => {
                    if (!envelope.ok) return;
                    setGranted(true);
                    props.onUpdated(envelope.data);
                  });
                }}
              >
                {R.grant}
              </Button>
              {record.space?.url && (
                <Link href={record.space.url} target="_blank">
                  {R.open}
                </Link>
              )}
            </Inline>
            {/* Live regions stay mounted, so a screen reader hears what appears in them. */}
            <Stack space="space.050">
              <div role="status">{granted && <Text as="p">{R.granted}</Text>}</div>
              <div role="alert">
                {grant.error && (
                  <Text as="p" color="color.text.danger">
                    {grant.error.message}
                  </Text>
                )}
              </div>
            </Stack>
          </Stack>
        )
      }
    />
  );
}
