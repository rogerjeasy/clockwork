import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import type { ProposalView } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import { StatusIcon, usePlatformContext } from '@clockwork/ui-shared';
import { useState } from 'react';
import { DRAFTS_COPY } from '../../copy';

const P = DRAFTS_COPY.proposal;

const styles = cssMap({
  card: {
    borderInlineStartWidth: token('border.width.selected'),
    borderInlineStartStyle: 'solid',
    borderInlineStartColor: token('color.border.discovery'),
    backgroundColor: token('color.background.discovery'),
    borderRadius: token('radius.small'),
    padding: token('space.100'),
    minWidth: '0',
  },
  text: { minWidth: '0', overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' },
});

/**
 * Words an agent proposed for this field (F5.3): shown beside the field, never
 * in it, until a person accepts them. The times they state are checked against
 * awareness, so a person sees a contradiction before taking the text.
 */
export function ProposalCard(props: {
  readonly fieldName: string;
  readonly proposal: ProposalView;
  readonly byName: string;
  readonly onAccept: (proposal: ProposalView) => Promise<void>;
  readonly onDismiss: (proposal: ProposalView) => Promise<void>;
}) {
  const { proposal } = props;
  const { timezone } = usePlatformContext();
  const [busy, setBusy] = useState<'accept' | 'dismiss' | null>(null);
  const run = async (which: 'accept' | 'dismiss') => {
    setBusy(which);
    try {
      await (which === 'accept' ? props.onAccept(proposal) : props.onDismiss(proposal));
    } finally {
      setBusy(null);
    }
  };
  const early = proposal.times.filter((t) => t.beforeAwareness);
  return (
    <Box xcss={styles.card} role="group" aria-label={P.label(props.fieldName)}>
      <Stack space="space.075">
        <Text as="p" size="small" weight="bold">
          {P.heading}
        </Text>
        <Box xcss={styles.text}>
          <Text as="p">{proposal.text}</Text>
        </Box>
        <Box xcss={styles.text}>
          <Text as="p" size="small" color="color.text.subtle">
            {P.by(props.byName, formatDual(proposal.at, timezone))}
            {proposal.basis !== null && ` · ${P.basis(proposal.basis)}`}
          </Text>
        </Box>
        {early.map((t) => (
          <Inline key={`${t.at}-${t.quote}`} space="space.075" alignBlock="start">
            <StatusIcon ok={false} label="" />
            <Box xcss={styles.text}>
              <Text as="p" size="small">
                {P.beforeAwareness(t.quote, formatDual(t.at, timezone))}
              </Text>
            </Box>
          </Inline>
        ))}
        <Text as="p" size="small" color="color.text.subtle">
          {P.notYet}
        </Text>
        <Inline space="space.100" shouldWrap>
          <Button
            appearance="primary"
            spacing="compact"
            aria-label={P.accept(props.fieldName)}
            isLoading={busy === 'accept'}
            isDisabled={busy !== null}
            onClick={() => void run('accept')}
          >
            {P.acceptShort}
          </Button>
          <Button
            spacing="compact"
            aria-label={P.dismiss(props.fieldName)}
            isLoading={busy === 'dismiss'}
            isDisabled={busy !== null}
            onClick={() => void run('dismiss')}
          >
            {P.dismissShort}
          </Button>
        </Inline>
      </Stack>
    </Box>
  );
}
