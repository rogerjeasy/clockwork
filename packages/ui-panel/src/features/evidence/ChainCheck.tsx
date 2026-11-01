import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import { Box, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import SectionMessage from '@atlaskit/section-message';
import { shortHash, type ChainCheck as Check } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import { useClient, usePlatformContext } from '@clockwork/ui-shared';
import { useState } from 'react';
import { EVIDENCE_TAB_COPY } from '../../copy';

const V = EVIDENCE_TAB_COPY.verify;
const styles = cssMap({ message: { paddingBlockStart: token('space.100') } });

function Result(props: { readonly check: Check }) {
  const { timezone } = usePlatformContext();
  const { check } = props;
  const at = V.at(formatDual(check.verifiedAt, timezone));
  if (check.status === 'broken') {
    return (
      <SectionMessage appearance="error" title={V.brokenTitle} headingLevel="h3">
        <Stack space="space.050">
          <Text as="p">{V.broken[check.reason](check.brokenAt)}</Text>
          <Text as="p">{V.brokenHelp}</Text>
          <Text as="p" size="small">
            {at}
          </Text>
        </Stack>
      </SectionMessage>
    );
  }
  return (
    <SectionMessage appearance={check.status === 'valid' ? 'success' : 'information'}>
      <Stack space="space.050">
        <Text as="p">
          {check.status === 'valid' ? V.valid(check.events, shortHash(check.headHash)) : V.empty}
        </Text>
        <Text as="p" size="small">
          {at}
        </Text>
      </Stack>
    </SectionMessage>
  );
}

/** "Verify chain" (S8): every stored hash recomputed on the server (F7 V6, V7). */
export function ChainCheck() {
  const client = useClient();
  const [busy, setBusy] = useState(false);
  const [check, setCheck] = useState<Check | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <Box>
      <Button
        isLoading={busy}
        onClick={() => {
          setBusy(true);
          setError(null);
          void client.invoke('v1.evidence.verify', {}).then((envelope) => {
            setBusy(false);
            if (envelope.ok) setCheck(envelope.data);
            else setError(envelope.error.message);
          });
        }}
      >
        {V.button}
      </Button>
      {/* Live regions stay mounted while empty; only a message takes up space. */}
      <Box role="status">
        {check && (
          <Box xcss={styles.message}>
            <Result check={check} />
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
  );
}
