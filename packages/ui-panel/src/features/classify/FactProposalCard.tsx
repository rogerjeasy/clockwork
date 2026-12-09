import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import Lozenge from '@atlaskit/lozenge';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import type { FactProposalView } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import { usePlatform, usePlatformContext } from '@clockwork/ui-shared';
import { useState } from 'react';
import { CLASSIFY_COPY } from '../../copy';
import { formatValue, type KnownFact } from './format';

const P = CLASSIFY_COPY.proposal;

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
  quote: {
    borderInlineStartWidth: token('border.width'),
    borderInlineStartStyle: 'solid',
    borderInlineStartColor: token('color.border'),
    paddingInlineStart: token('space.100'),
    margin: '0',
    minWidth: '0',
    overflowWrap: 'anywhere',
    whiteSpace: 'pre-wrap',
  },
  text: { minWidth: '0', overflowWrap: 'anywhere' },
});

/**
 * A value an agent proposed for this fact (ADR-49), shown beside the fact,
 * never in it, with the incident's words the server found. A person who may
 * enter facts accepts it, which records it in their name, or dismisses it.
 */
export function FactProposalCard(props: {
  readonly fact: KnownFact;
  readonly label: string;
  readonly proposal: FactProposalView;
  readonly byName: string;
  readonly canAct: boolean;
  readonly onAccept: (proposal: FactProposalView) => Promise<void>;
  readonly onDismiss: (proposal: FactProposalView) => Promise<void>;
}) {
  const { proposal, label } = props;
  const { timezone, locale, issueKey } = usePlatformContext();
  const platform = usePlatform();
  const [busy, setBusy] = useState<'accept' | 'dismiss' | null>(null);
  const run = async (which: 'accept' | 'dismiss') => {
    setBusy(which);
    try {
      await (which === 'accept' ? props.onAccept(proposal) : props.onDismiss(proposal));
    } finally {
      setBusy(null);
    }
  };
  const { commentId } = proposal;
  return (
    <Box xcss={styles.card} role="group" aria-label={P.label(label)}>
      <Stack space="space.075">
        <Inline space="space.075" alignBlock="center" shouldWrap>
          <Text as="p" size="small" weight="bold">
            {P.heading}
          </Text>
          {proposal.differs && <Lozenge appearance="moved">{P.differs}</Lozenge>}
        </Inline>
        <Text as="p">{P.value(formatValue(props.fact.path, proposal.value, 'exact', locale))}</Text>
        <Inline space="space.075" alignBlock="center" shouldWrap>
          <Text as="p" size="small" color="color.text.subtle">
            {P.from[proposal.source]}
          </Text>
          {commentId !== null && issueKey !== undefined && (
            <Button
              appearance="subtle"
              spacing="compact"
              onClick={() =>
                void platform.navigate(`/browse/${issueKey}?focusedCommentId=${commentId}`)
              }
            >
              {P.openComment}
            </Button>
          )}
        </Inline>
        <Box as="blockquote" xcss={styles.quote}>
          <Text as="p">{proposal.quote}</Text>
        </Box>
        <Box xcss={styles.text}>
          <Text as="p" size="small" color="color.text.subtle">
            {P.by(props.byName, formatDual(proposal.at, timezone))}
          </Text>
        </Box>
        <Text as="p" size="small" color="color.text.subtle">
          {P.notYet}
        </Text>
        {props.canAct && (
          <Inline space="space.100" shouldWrap>
            <Button
              appearance="primary"
              spacing="compact"
              aria-label={P.accept(label)}
              isLoading={busy === 'accept'}
              isDisabled={busy !== null}
              onClick={() => void run('accept')}
            >
              {P.acceptShort}
            </Button>
            <Button
              spacing="compact"
              aria-label={P.dismiss(label)}
              isLoading={busy === 'dismiss'}
              isDisabled={busy !== null}
              onClick={() => void run('dismiss')}
            >
              {P.dismissShort}
            </Button>
          </Inline>
        )}
      </Stack>
    </Box>
  );
}
