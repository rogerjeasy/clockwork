import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import type { DraftFieldView, ProposalView } from '@clockwork/shared';
import { StatusIcon, usePlatformContext } from '@clockwork/ui-shared';
import { DRAFTS_COPY } from '../../copy';
import { fieldName, formatDraftValue, movesWithClock, originText } from './format';
import { ProposalCard } from './ProposalCard';

const F = DRAFTS_COPY.field;

const styles = cssMap({
  row: {
    paddingBlock: token('space.100'),
    borderBlockEndWidth: token('border.width'),
    borderBlockEndStyle: 'solid',
    borderBlockEndColor: token('color.border'),
    minWidth: '0',
  },
  text: { minWidth: '0', overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' },
});

/** A warning beside its decorative icon: the text says the same, so the icon has no label. */
function Warning({ children }: { readonly children: string }) {
  return (
    <Inline space="space.075" alignBlock="start">
      <StatusIcon ok={false} label="" />
      <Box xcss={styles.text}>
        <Text as="p" size="small">
          {children}
        </Text>
      </Box>
    </Inline>
  );
}

/** One field of a notice: the law's label, its value, where the value came from and what to check. */
export function DraftFieldRow(props: {
  readonly field: DraftFieldView;
  readonly onEdit: (fieldId: string) => void;
  /** Replaces what the field's text flagged with a note of what was removed (F5 D7). */
  readonly onMask: (fieldId: string) => void;
  /** Proposed words (F5.3): who ran the agent, and what accepting or dismissing does. */
  readonly proposals: {
    readonly nameOf: (accountId: string) => string;
    readonly onAccept: (fieldId: string, proposal: ProposalView) => Promise<void>;
    readonly onDismiss: (proposal: ProposalView) => Promise<void>;
  };
}) {
  const { field } = props;
  const { timezone, locale } = usePlatformContext();
  const value = (v: DraftFieldView['value']) => formatDraftValue(field, v, timezone, locale);
  const name = fieldName(field);
  return (
    <Box as="li" xcss={styles.row}>
      <Stack space="space.075">
        <Inline space="space.100" spread="space-between" alignBlock="start">
          <Box xcss={styles.text}>
            <Text as="span" weight="medium">
              {name}
            </Text>
          </Box>
          <Button
            spacing="compact"
            appearance="subtle"
            aria-label={F.edit(name)}
            onClick={() => {
              props.onEdit(field.id);
            }}
          >
            {DRAFTS_COPY.notice.editShort}
          </Button>
        </Inline>
        <Box xcss={styles.text}>
          <Text as="p" color={field.value === null ? 'color.text.subtlest' : 'color.text'}>
            {value(field.value)}
          </Text>
        </Box>
        <Text as="p" size="small" color="color.text.subtle">
          {[F.requirement[field.required], originText(field)].join(' · ')}
        </Text>
        {field.condition !== null && (
          <Box xcss={styles.text}>
            <Text as="p" size="small" color="color.text.subtlest">
              {F.onlyWhen(field.condition)}
            </Text>
          </Box>
        )}
        {movesWithClock(field) && (
          <Text as="p" size="small" color="color.text.subtle">
            {F.movesWithClock}
          </Text>
        )}
        {field.proposal && (
          <ProposalCard
            fieldName={name}
            proposal={field.proposal}
            byName={props.proposals.nameOf(field.proposal.by)}
            onAccept={(proposal) => props.proposals.onAccept(field.id, proposal)}
            onDismiss={props.proposals.onDismiss}
          />
        )}
        {field.changedSince && <Warning>{F.changed(value(field.changedSince.fresh))}</Warning>}
        {field.findings.map((finding) => (
          <Warning key={`${finding.kind}-${String(finding.start)}`}>
            {`${F.findings[finding.kind]}. ${F.findingAdvice}`}
          </Warning>
        ))}
        {field.findings.length > 0 && (
          <Box>
            <Button
              spacing="compact"
              aria-label={F.mask(name)}
              onClick={() => {
                props.onMask(field.id);
              }}
            >
              {F.maskShort}
            </Button>
          </Box>
        )}
      </Stack>
    </Box>
  );
}
