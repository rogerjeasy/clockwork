import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import type { AwarenessView } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import { StatusIcon, useQuery } from '@clockwork/ui-shared';
import { AWARENESS_COPY, gapText } from '../../copy';

const A = AWARENESS_COPY.line;

const styles = cssMap({
  line: { minWidth: '0', overflowWrap: 'anywhere' },
  flag: {
    paddingBlock: token('space.100'),
    paddingInline: token('space.150'),
    borderRadius: token('radius.medium'),
    borderWidth: token('border.width'),
    borderStyle: 'solid',
    borderColor: token('color.border'),
    borderInlineStartColor: token('color.border.warning'),
    borderInlineStartWidth: token('border.width.selected'),
    backgroundColor: token('color.background.neutral.subtle'),
    minWidth: '0',
  },
  plain: { minWidth: '0' },
});

function basisText(view: AwarenessView): string {
  const by = view.statement?.byName ?? A.someone;
  if (view.basis === 'corrected') return A.basis.corrected(by);
  if (view.basis === 'kept') return A.basis.kept(by);
  return A.basis.created;
}

function verdictText(view: AwarenessView): string {
  if (view.verdict === 'drill') return A.drill;
  if (view.verdict === 'reviewed') return A.reviewed;
  return A.consistent;
}

/**
 * The anchor most clocks run from, and whether anything says the organisation
 * knew earlier (F13). The signs are read live, as the viewer, after the board.
 */
export function AwarenessLine(props: {
  readonly fallbackAt: string;
  readonly zone: string;
  readonly onReview: (view: AwarenessView) => void;
}) {
  const query = useQuery('v1.awareness.get', {});
  const { zone } = props;
  if (query.status === 'loading') {
    return (
      <Text as="p" size="small" color="color.text.subtle">
        {A.at(formatDual(props.fallbackAt, zone))} · {A.checking}
      </Text>
    );
  }
  if (query.status === 'error') {
    return (
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Text as="p" size="small" color="color.text.subtle">
          {A.at(formatDual(props.fallbackAt, zone))} · {A.failed}
        </Text>
        <Button appearance="subtle" spacing="compact" onClick={query.retry}>
          {A.retry}
        </Button>
      </Inline>
    );
  }
  const view = query.data;
  const unread = view.sources.filter((source) => source.status === 'unavailable').length;
  const head = `${A.at(formatDual(view.awarenessAt, zone))} · ${basisText(view)}`;
  const reviewButton = (label: string) =>
    view.verdict === 'drill' ? null : (
      <Button
        appearance={view.verdict === 'earlier_sign' && view.canRecord ? 'default' : 'subtle'}
        spacing="compact"
        onClick={() => {
          props.onReview(view);
        }}
      >
        {label}
      </Button>
    );
  if (view.verdict === 'earlier_sign' && view.earliest && view.gapMinutes !== null) {
    return (
      <Box as="section" aria-label={A.region} xcss={styles.flag}>
        <Stack space="space.075">
          <Inline space="space.075" alignBlock="start">
            <StatusIcon ok={false} label={A.region} />
            <Box xcss={styles.line}>
              <Text as="p" weight="bold">
                {A.earlier(gapText(view.gapMinutes))}
              </Text>
            </Box>
          </Inline>
          <Box xcss={styles.line}>
            <Text as="p" size="small">
              {A.earliest(
                formatDual(view.earliest.at, zone),
                view.earliest.quote
                  ? `“${view.earliest.quote}”${view.earliest.who ? ` (${view.earliest.who})` : ''}`
                  : view.earliest.summary,
              )}
            </Text>
          </Box>
          <Box xcss={styles.line}>
            <Text as="p" size="small" color="color.text.subtle">
              {head} · {A.effects(view.effects.length)}
              {unread > 0 ? ` · ${A.unread(unread)}` : ''}
            </Text>
          </Box>
          <Box>{reviewButton(A.review)}</Box>
        </Stack>
      </Box>
    );
  }
  return (
    <Box as="section" aria-label={A.region} xcss={styles.plain}>
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Box xcss={styles.line}>
          <Text as="p" size="small" color="color.text.subtle">
            {head} · {verdictText(view)}
            {unread > 0 ? ` · ${A.unread(unread)}` : ''}
          </Text>
        </Box>
        {reviewButton(A.details)}
      </Inline>
    </Box>
  );
}
