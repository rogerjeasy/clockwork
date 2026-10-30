import Button from '@atlaskit/button/new';
import Modal, { ModalBody, ModalFooter, ModalHeader, ModalTitle } from '@atlaskit/modal-dialog';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import SectionMessage from '@atlaskit/section-message';
import { cssMap } from '@atlaskit/css';
import { token } from '@atlaskit/tokens';
import type { ErrorBody } from '@clockwork/shared';
import { useState, type ReactNode } from 'react';
import { COPY } from '../copy';

export interface RecordField {
  readonly label: string;
  readonly value: ReactNode;
}

export interface ConfirmLegalActionModalProps {
  readonly title: string;
  /** The fields of the record the action writes, shown before it is taken. */
  readonly record: readonly RecordField[];
  readonly confirmLabel: string;
  /** False until the form is complete. */
  readonly canConfirm: boolean;
  /** Resolves to null on success, or the error to show. */
  readonly onConfirm: () => Promise<ErrorBody | null>;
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
 * through this dialog: it shows the record that will be written and says it
 * cannot be undone (DESIGN.md §6). A failure keeps the dialog and the input.
 */
export function ConfirmLegalActionModal(props: ConfirmLegalActionModalProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ErrorBody | null>(null);

  async function confirm() {
    setPending(true);
    setError(null);
    const failure = await props.onConfirm();
    setPending(false);
    if (failure) setError(failure);
    else props.onClose();
  }

  return (
    <Modal onClose={props.onClose} width="medium">
      <ModalHeader hasCloseButton>
        <ModalTitle>{props.title}</ModalTitle>
      </ModalHeader>
      <ModalBody>
        <Stack space="space.200">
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
          {error && (
            // An alert, so a failed confirmation is announced, not only shown.
            <Box role="alert">
              <SectionMessage appearance="error" title={COPY.error.title} headingLevel="h2">
                <Text as="p">{error.message}</Text>
              </SectionMessage>
            </Box>
          )}
        </Stack>
      </ModalBody>
      <ModalFooter>
        <Button appearance="subtle" onClick={props.onClose} isDisabled={pending}>
          {COPY.legal.cancel}
        </Button>
        <Button
          appearance="primary"
          onClick={() => void confirm()}
          isDisabled={!props.canConfirm}
          isLoading={pending}
        >
          {props.confirmLabel}
        </Button>
      </ModalFooter>
    </Modal>
  );
}
