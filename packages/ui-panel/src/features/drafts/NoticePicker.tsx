import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import type { DraftsView } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import { StateLozenge, usePlatformContext } from '@clockwork/ui-shared';
import { DRAFTS_COPY } from '../../copy';

const C = DRAFTS_COPY;

const styles = cssMap({
  // The list lays itself out: a wrapper between <ul> and <li> breaks list semantics.
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: token('space.100'),
    paddingInlineStart: token('space.0'),
    marginBlock: token('space.0'),
    listStyle: 'none',
  },
  item: {
    paddingBlock: token('space.100'),
    paddingInline: token('space.150'),
    borderRadius: token('radius.medium'),
    borderWidth: token('border.width'),
    borderStyle: 'solid',
    borderColor: token('color.border'),
    minWidth: '0',
  },
  text: { minWidth: '0', overflowWrap: 'anywhere' },
});

/** The incident's notices, each with its deadline and draft status; one opens the form. */
export function NoticePicker(props: {
  readonly view: DraftsView;
  readonly onOpen: (obligationKey: string) => void;
}) {
  const { timezone } = usePlatformContext();
  return (
    <Box as="ul" xcss={styles.list} aria-label={C.notices}>
      {props.view.obligations.map((o) => (
        <Box as="li" key={o.key} xcss={styles.item}>
          <Inline space="space.100" spread="space-between" alignBlock="center" shouldWrap>
            <Box xcss={styles.text}>
              <Stack space="space.025">
                <Text as="span" weight="medium">
                  {o.title}
                </Text>
                <Text as="span" size="small" color="color.text.subtle">
                  {[
                    o.counterpart,
                    o.entityName,
                    o.dueAt &&
                      `${formatDual(o.dueAt, timezone)}${o.awaitingDecision ? ` · ${C.notice.ifNotifiable}` : ''}`,
                    o.latestVersion === null
                      ? C.notice.notStarted
                      : C.notice.version(o.latestVersion),
                    o.latestVersion !== null && o.approval === 'approved' && C.notice.approved,
                    o.latestVersion !== null &&
                      o.approval === 'awaiting' &&
                      C.notice.awaitingApproval,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </Stack>
            </Box>
            <Inline space="space.100" alignBlock="center">
              <StateLozenge state={o.state} />
              {o.hasTemplate ? (
                <Button
                  spacing="compact"
                  aria-label={C.notice.open(o.entityName ? `${o.title}, ${o.entityName}` : o.title)}
                  onClick={() => {
                    props.onOpen(o.key);
                  }}
                >
                  {C.notice.draft}
                </Button>
              ) : (
                <Text as="span" size="small" color="color.text.subtlest">
                  {C.notice.noTemplate}
                </Text>
              )}
            </Inline>
          </Inline>
        </Box>
      ))}
    </Box>
  );
}
