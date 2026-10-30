import Button from '@atlaskit/button/new';
import Heading from '@atlaskit/heading';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import SectionMessage from '@atlaskit/section-message';
import { cssMap } from '@atlaskit/css';
import { token } from '@atlaskit/tokens';
import type { ErrorBody } from '@clockwork/shared';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { COPY } from '../copy';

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
  // Fills the Forge modal: the content scrolls and the actions stay in view.
  page: {
    display: 'flex',
    flexDirection: 'column',
    height: '100vh',
    minWidth: '0',
  },
  body: {
    flexGrow: 1,
    minHeight: '0',
    overflowY: 'auto',
    paddingBlock: token('space.300'),
    paddingInline: token('space.300'),
  },
  footer: {
    paddingBlock: token('space.200'),
    paddingInline: token('space.300'),
    borderBlockStartWidth: token('border.width'),
    borderBlockStartStyle: 'solid',
    borderBlockStartColor: token('color.border'),
  },
  record: {
    paddingBlock: token('space.150'),
    paddingInline: token('space.150'),
    borderRadius: token('radius.small'),
    backgroundColor: token('color.background.neutral.subtle.hovered'),
  },
  term: { minWidth: '0', overflowWrap: 'anywhere' },
  // Focused on open so the title is announced; it is not a control, so no ring.
  title: { outlineStyle: 'none' },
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
  const titleId = useId();
  const heading = useRef<HTMLDivElement>(null);
  // The title is announced first, as a dialog's would be.
  useEffect(() => {
    heading.current?.focus();
  }, []);

  async function confirm() {
    if (!props.canConfirm || pending) return;
    setPending(true);
    setError(null);
    const failure = await props.onConfirm();
    setPending(false);
    if (failure) setError(failure);
  }

  return (
    <Box
      as="form"
      aria-labelledby={titleId}
      xcss={styles.page}
      onSubmit={(event) => {
        event.preventDefault();
        void confirm();
      }}
      // Keys typed in the modal never reach the Jira page, so Escape is handled
      // here; an open menu inside the form claims it first by preventing default.
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented && !pending) props.onClose();
      }}
    >
      <Box xcss={styles.body}>
        <Stack space="space.200">
          <Box ref={heading} tabIndex={-1} xcss={styles.title}>
            <Heading size="medium" as="h1" id={titleId}>
              {props.title}
            </Heading>
          </Box>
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
        </Stack>
      </Box>
      <Box as="footer" xcss={styles.footer}>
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
      </Box>
    </Box>
  );
}
