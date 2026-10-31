import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import { Fieldset } from '@atlaskit/form';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { RadioGroup } from '@atlaskit/radio';
import { token } from '@atlaskit/tokens';
import type { DraftsView } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import { LoadingSkeleton, QueryBoundary, usePlatformContext, useQuery } from '@clockwork/ui-shared';
import { DialogFrame } from '@clockwork/ui-shared/legal';
import { useState } from 'react';
import { DRAFTS_COPY } from '../../copy';
import { fieldName, formatDraftValue } from './format';

const C = DRAFTS_COPY.compare;

const styles = cssMap({
  change: {
    paddingBlock: token('space.100'),
    borderBlockEndWidth: token('border.width'),
    borderBlockEndStyle: 'solid',
    borderBlockEndColor: token('color.border'),
  },
  text: { minWidth: '0', overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' },
});

type Selected = NonNullable<DraftsView['selected']>;

/** Two versions of a notice, field by field: what regulators expect between reports (DESIGN.md S5). */
export default function DraftCompareDialog(props: {
  readonly view: DraftsView;
  readonly onClose: () => void;
}) {
  const { timezone } = usePlatformContext();
  const selected = props.view.selected;
  const versions = selected?.versions ?? [];
  const latest = versions.at(-1)?.number ?? 1;
  const [from, setFrom] = useState(Math.max(latest - 1, 1));
  const [to, setTo] = useState(latest);
  const options = versions.map((v) => ({
    value: String(v.number),
    label: `${DRAFTS_COPY.notice.version(v.number)} · ${formatDual(v.savedAt, timezone)}`,
  }));
  if (!selected) return null;
  return (
    <DialogFrame
      title={C.title}
      onClose={props.onClose}
      footer={
        <Inline alignInline="end">
          <Button appearance="primary" onClick={props.onClose}>
            {C.close}
          </Button>
        </Inline>
      }
    >
      <Inline space="space.300" shouldWrap>
        <Fieldset legend={C.from}>
          <RadioGroup
            name="cw-compare-from"
            value={String(from)}
            options={options}
            onChange={(event) => {
              setFrom(Number(event.currentTarget.value));
            }}
          />
        </Fieldset>
        <Fieldset legend={C.to}>
          <RadioGroup
            name="cw-compare-to"
            value={String(to)}
            options={options}
            onChange={(event) => {
              setTo(Number(event.currentTarget.value));
            }}
          />
        </Fieldset>
      </Inline>
      <Changes selected={selected} from={from} to={to} />
    </DialogFrame>
  );
}

/** The fields that changed between two saved versions, before and after. */
export function Changes(props: {
  readonly selected: Selected;
  readonly from: number;
  readonly to: number;
}) {
  const { timezone, locale } = usePlatformContext();
  const query = useQuery('v1.drafts.compare', {
    obligationKey: props.selected.obligationKey,
    from: props.from,
    to: props.to,
  });
  const fieldOf = (fieldId: string) => props.selected.fields.find((f) => f.id === fieldId);
  return (
    <QueryBoundary query={query} loading={<LoadingSkeleton lines={3} />}>
      {({ changes }) =>
        changes.length === 0 ? (
          <Text as="p">{C.none}</Text>
        ) : (
          <Stack space="space.0">
            {changes.map((change) => {
              const field = fieldOf(change.fieldId) ?? { type: 'text' as const };
              const show = (v: typeof change.before) =>
                formatDraftValue(field, v, timezone, locale);
              return (
                <Box key={change.fieldId} xcss={styles.change}>
                  <Stack space="space.050">
                    <Text as="p" weight="medium">
                      {fieldName({ id: change.fieldId, label: change.label })}
                    </Text>
                    <Box xcss={styles.text}>
                      <Text
                        as="p"
                        size="small"
                        color="color.text.subtle"
                      >{`${C.before}: ${show(change.before)}`}</Text>
                    </Box>
                    <Box xcss={styles.text}>
                      <Text as="p" size="small">{`${C.after}: ${show(change.after)}`}</Text>
                    </Box>
                  </Stack>
                </Box>
              );
            })}
          </Stack>
        )
      }
    </QueryBoundary>
  );
}
