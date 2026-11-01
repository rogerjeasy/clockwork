import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import Lozenge from '@atlaskit/lozenge';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import Tooltip from '@atlaskit/tooltip';
import { token } from '@atlaskit/tokens';
import { shortHash, type EntryDetailView, type EvidenceEntryView } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import { usePlatformContext } from '@clockwork/ui-shared';
import { useId, useState } from 'react';
import { EVIDENCE_TAB_COPY } from '../../copy';

const C = EVIDENCE_TAB_COPY;

const styles = cssMap({
  entry: {
    paddingBlock: token('space.100'),
    borderBlockEndWidth: token('border.width'),
    borderBlockEndStyle: 'solid',
    borderBlockEndColor: token('color.border'),
    minWidth: '0',
  },
  text: { minWidth: '0', overflowWrap: 'anywhere' },
  details: { margin: token('space.0'), minWidth: '0' },
  term: { font: token('font.body.small'), color: token('color.text.subtle') },
  value: {
    marginInlineStart: token('space.0'),
    marginBlockEnd: token('space.075'),
    minWidth: '0',
    overflowWrap: 'anywhere',
  },
  // Recorded data wraps rather than scrolling the panel sideways.
  json: {
    font: token('font.code'),
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    marginBlock: token('space.0'),
    paddingBlock: token('space.100'),
    paddingInline: token('space.100'),
    borderRadius: token('radius.medium'),
    backgroundColor: token('color.background.neutral'),
  },
});

/** Copies an event's full hash on click (S8); shown shortened, the full value in the tooltip. */
function HashChip(props: { readonly hash: string; readonly onCopied: (copied: boolean) => void }) {
  return (
    <Tooltip content={props.hash}>
      <Button
        appearance="subtle"
        spacing="compact"
        aria-label={C.hash.label(shortHash(props.hash))}
        onClick={() => {
          // Forge iframes allow clipboard writes a click starts (F5.2 spike); an
          // older browser without the API reads as a refusal.
          Promise.resolve()
            .then(() => navigator.clipboard.writeText(props.hash))
            .then(
              () => {
                props.onCopied(true);
              },
              () => {
                props.onCopied(false);
              },
            );
        }}
      >
        {shortHash(props.hash)}
      </Button>
    </Tooltip>
  );
}

function DetailValue(props: {
  readonly detail: EntryDetailView;
  readonly nameOf: (id: string) => string;
}) {
  const { timezone } = usePlatformContext();
  const { detail } = props;
  switch (detail.kind) {
    case 'text':
      return <>{detail.text}</>;
    case 'instant':
      return <time dateTime={detail.at}>{formatDual(detail.at, timezone)}</time>;
    case 'people':
      return <>{detail.accountIds.map(props.nameOf).join(', ')}</>;
    case 'hash':
      return <>{detail.hash}</>;
  }
}

/** One event of the record: when, what, who and its hash, expanding to its details (S8). */
export function EvidenceEntry(props: {
  readonly entry: EvidenceEntryView;
  readonly nameOf: (accountId: string) => string;
  readonly onCopied: (copied: boolean) => void;
}) {
  const { entry } = props;
  const { timezone } = usePlatformContext();
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const actor = entry.actor === null ? C.system : props.nameOf(entry.actor);
  return (
    <Box as="li" xcss={styles.entry}>
      <Stack space="space.050">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Text size="small" color="color.text.subtle">
            <time dateTime={entry.at}>{formatDual(entry.at, timezone)}</time>
          </Text>
          <Lozenge>{C.category[entry.category]}</Lozenge>
        </Inline>
        <Box xcss={styles.text}>
          <Text as="p" weight="medium">
            {entry.title}
          </Text>
        </Box>
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Text size="small" color="color.text.subtle">
            {C.by(actor)}
          </Text>
          <HashChip hash={entry.hash} onCopied={props.onCopied} />
          <Button
            appearance="subtle"
            spacing="compact"
            aria-expanded={open}
            aria-controls={detailsId}
            onClick={() => {
              setOpen((was) => !was);
            }}
          >
            {open ? C.hideDetails : C.showDetails}
          </Button>
        </Inline>
        <div id={detailsId}>
          {open && (
            <Box role="group" aria-label={C.detailsLabel(entry.title)}>
              <Stack space="space.100">
                {entry.details.length === 0 ? (
                  <Text as="p" size="small" color="color.text.subtle">
                    {C.noDetails}
                  </Text>
                ) : (
                  <Box as="dl" xcss={styles.details}>
                    {entry.details.map((detail) => (
                      <div key={`${detail.label}|${detail.kind}`}>
                        <Box as="dt" xcss={styles.term}>
                          {detail.label}
                        </Box>
                        <Box as="dd" xcss={styles.value}>
                          <DetailValue detail={detail} nameOf={props.nameOf} />
                        </Box>
                      </div>
                    ))}
                  </Box>
                )}
                <Text as="p" size="small" weight="medium">
                  {C.recordedData}
                </Text>
                <Box as="pre" xcss={styles.json}>
                  {entry.data}
                </Box>
              </Stack>
            </Box>
          )}
        </div>
      </Stack>
    </Box>
  );
}
