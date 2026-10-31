import Button from '@atlaskit/button/new';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import SectionMessage from '@atlaskit/section-message';
import { cssMap } from '@atlaskit/css';
import { token } from '@atlaskit/tokens';
import type { ErrorBody } from '@clockwork/shared';
import { useState, type ReactNode } from 'react';
import { COPY } from '../copy';
import { DialogFrame } from './DialogFrame';

export interface RecordField {
  readonly label: string;
  readonly value: ReactNode;
}

export interface ConfirmLegalActionProps {
  readonly title: string;
  /** The fields of the record the action writes, shown before it is taken. */
  readonly record: readonly RecordField[];
  readonly confirmLabel: string;
  /** False until the form is complete. */
  readonly canConfirm: boolean;
  /**
   * Resolves to null on success, or the error to show. On success the action
   * closes the surface itself, handing back the new board.
   */
  readonly onConfirm: () => Promise<ErrorBody | null>;
  /** Cancels without acting. */
  readonly onClose: () => void;
  /** The form that completes the record. */
  readonly children?: ReactNode;
}

const styles = cssMap({
  record: {
    paddingBlock: token('space.150'),
    paddingInline: token('space.150'),
    borderRadius: token('radius.small'),
    backgroundColor: token('color.background.neutral.subtle.hovered'),
  },
  term: { minWidth: '0', overflowWrap: 'anywhere' },
});

/**
 * Every legal action (record a decision, pause, extend, add an obligation) goes
 * through this form: it shows the record that will be written and says it
 * cannot be undone (DESIGN.md §6). A failure keeps the form and the input.
 *
 * It fills a Forge modal, which supplies the overlay, the focus trap and Escape
 * across the whole Jira page; a modal drawn inside the panel's iframe would be
 * boxed into the panel (docs/standards/ui.md).
 */
export function ConfirmLegalAction(props: ConfirmLegalActionProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ErrorBody | null>(null);

  async function confirm() {
    if (!props.canConfirm || pending) return;
    setPending(true);
    setError(null);
    const failure = await props.onConfirm();
    setPending(false);
    if (failure) setError(failure);
  }

  return (
    <DialogFrame
      title={props.title}
      onClose={props.onClose}
      busy={pending}
      onSubmit={() => {
        void confirm();
      }}
      footer={
        <Stack space="space.150">
          {error && (
            // An alert beside the button that failed, so it is announced and
            // seen even when the form above is scrolled.
            <Box role="alert">
              <SectionMessage appearance="error" title={COPY.error.title} headingLevel="h2">
                <Text as="p">{error.message}</Text>
              </SectionMessage>
            </Box>
          )}
          <Inline space="space.100" alignInline="end" shouldWrap>
            <Button appearance="subtle" onClick={props.onClose} isDisabled={pending}>
              {COPY.legal.cancel}
            </Button>
            <Button
              type="submit"
              appearance="primary"
              isDisabled={!props.canConfirm}
              isLoading={pending}
            >
              {props.confirmLabel}
            </Button>
          </Inline>
        </Stack>
      }
    >
      {props.children}
      <Stack space="space.075">
        <Text as="p" weight="medium">
          {COPY.legal.recordHeading}
        </Text>
        <Box xcss={styles.record}>
          <Stack space="space.075">
            {props.record.map((field) => (
              <Inline key={field.label} space="space.100" shouldWrap>
                <Text as="span" color="color.text.subtle">
                  {field.label}
                </Text>
                <Box xcss={styles.term}>
                  <Text as="span" weight="medium">
                    {field.value}
                  </Text>
                </Box>
              </Inline>
            ))}
          </Stack>
        </Box>
        <Text as="p" size="small" color="color.text.subtle">
          {COPY.legal.irreversible}
        </Text>
      </Stack>
    </DialogFrame>
  );
}
