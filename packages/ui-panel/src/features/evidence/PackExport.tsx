import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import { token } from '@atlaskit/tokens';
import { Box, Stack, Text } from '@atlaskit/primitives/compiled';
import SectionMessage, { SectionMessageAction } from '@atlaskit/section-message';
import type { OutputOf } from '@clockwork/shared';
import { useClient } from '@clockwork/ui-shared';
import { useEffect, useState } from 'react';
import { EVIDENCE_TAB_COPY } from '../../copy';
import { download, fileUrl } from '../drafts/download';

const P = EVIDENCE_TAB_COPY.pack;
const styles = cssMap({
  wrap: { minWidth: '0', overflowWrap: 'anywhere' },
  message: { paddingBlockStart: token('space.100') },
});

type Pack = OutputOf<'v1.evidence.exportPack'>;

/** "Export evidence pack" (S8, F7.2): a ZIP built on the server, downloaded, recorded as evidence. */
export function PackExport() {
  const client = useClient();
  const [busy, setBusy] = useState(false);
  const [taken, setTaken] = useState<{ pack: Pack; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const url = taken?.url;
  // The pack stays offered until another replaces it or the tab closes.
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  return (
    <Stack space="space.100">
      <Text as="p" size="small" color="color.text.subtle">
        {P.help}
      </Text>
      <Box>
        <Button
          appearance="primary"
          isLoading={busy}
          onClick={() => {
            setBusy(true);
            setError(null);
            void client
              .invoke('v1.evidence.exportPack', { idempotencyKey: crypto.randomUUID() })
              .then((envelope) => {
                setBusy(false);
                if (!envelope.ok) {
                  setError(envelope.error.message);
                  return;
                }
                const next = { pack: envelope.data, url: fileUrl(envelope.data) };
                download(next.url, next.pack.filename);
                setTaken(next);
              });
          }}
        >
          {P.button}
        </Button>
        {/* Live regions stay mounted while empty; only a message takes up space. */}
        <Box role="status">
          {taken && (
            <Box xcss={styles.message}>
              <SectionMessage
                appearance="success"
                actions={
                  <SectionMessageAction
                    onClick={() => {
                      download(taken.url, taken.pack.filename);
                    }}
                  >
                    {P.again}
                  </SectionMessageAction>
                }
              >
                {/* A file name has no spaces to break at in a narrow panel. */}
                <Box xcss={styles.wrap}>
                  <Text as="p">{P.done(taken.pack.filename, taken.pack.files)}</Text>
                </Box>
              </SectionMessage>
            </Box>
          )}
        </Box>
        <Box role="alert">
          {error !== null && (
            <Box xcss={styles.message}>
              <SectionMessage appearance="error">
                <Text as="p">{error}</Text>
              </SectionMessage>
            </Box>
          )}
        </Box>
      </Box>
    </Stack>
  );
}
