import Button from '@atlaskit/button/new';
import Heading from '@atlaskit/heading';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import SectionMessage, { SectionMessageAction } from '@atlaskit/section-message';
import type { CatalogueChangeInput, CatalogueView } from '@clockwork/shared';
import { Card, focusIfAllowed, useMutation } from '@clockwork/ui-shared';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CATALOGUE_COPY } from '../../copy';

const C = CATALOGUE_COPY.form;

/** Applies one change on top of the version the page shows (F1.2 C3); a fresh key per form. */
export function useCatalogueChange(view: CatalogueView) {
  const mutation = useMutation('v1.catalogue.change');
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  return {
    pending: mutation.pending,
    error: mutation.error,
    async run(change: CatalogueChangeInput): Promise<CatalogueView | null> {
      const envelope = await mutation.run({
        change,
        expectedVersion: view.changed?.version ?? 0,
        idempotencyKey,
      });
      return envelope.ok ? envelope.data : null;
    },
  };
}

/**
 * The frame every item form shares: its title, the fields, Save and Cancel,
 * and for an item already saved, Remove with a confirmation that says what
 * removing it does (C6), or why it cannot go yet.
 */
export function ItemForm(props: {
  readonly title: string;
  readonly children: ReactNode;
  readonly pending: boolean;
  readonly error: string | null;
  readonly onSave: () => void;
  readonly onCancel: () => void;
  /** Reads the catalogue again and closes the form, after someone else changed it. */
  readonly onReload: () => void;
  readonly remove?: {
    readonly label: string;
    readonly confirm: string;
    /** Why it cannot be removed yet; Remove is then refused with this. */
    readonly blocked: string | null;
    readonly onConfirm: () => void;
  };
}) {
  const [confirming, setConfirming] = useState(false);
  const { remove } = props;
  // Opening the form, and asking to confirm, move focus there, so keyboard and
  // screen-reader users are not left on a button that has gone.
  const heading = useRef<HTMLDivElement>(null);
  const confirmation = useRef<HTMLDivElement>(null);
  useEffect(() => {
    focusIfAllowed(heading.current);
  }, []);
  useEffect(() => {
    if (confirming) focusIfAllowed(confirmation.current);
  }, [confirming]);
  return (
    <Card label={props.title}>
      <Stack space="space.200">
        <Box ref={heading} tabIndex={-1}>
          <Heading size="small" as="h3">
            {props.title}
          </Heading>
        </Box>
        {props.children}
        {props.error !== null && (
          <SectionMessage
            appearance="error"
            actions={
              <SectionMessageAction onClick={props.onReload}>{C.reload}</SectionMessageAction>
            }
          >
            <Text as="p">{props.error}</Text>
          </SectionMessage>
        )}
        {confirming && remove && (
          <Box ref={confirmation} tabIndex={-1}>
            <SectionMessage appearance="warning">
              <Stack space="space.100">
                <Text as="p">{remove.blocked ?? remove.confirm}</Text>
                <Inline space="space.100">
                  {remove.blocked === null && (
                    <Button
                      appearance="danger"
                      isLoading={props.pending}
                      onClick={remove.onConfirm}
                    >
                      {C.confirm}
                    </Button>
                  )}
                  <Button
                    appearance="subtle"
                    onClick={() => {
                      setConfirming(false);
                    }}
                  >
                    {C.keep}
                  </Button>
                </Inline>
              </Stack>
            </SectionMessage>
          </Box>
        )}
        <Inline space="space.100" spread="space-between" shouldWrap>
          <Inline space="space.100">
            <Button appearance="primary" isLoading={props.pending} onClick={props.onSave}>
              {C.save}
            </Button>
            <Button appearance="subtle" onClick={props.onCancel}>
              {C.cancel}
            </Button>
          </Inline>
          {remove && !confirming && (
            <Button
              appearance="danger"
              onClick={() => {
                setConfirming(true);
              }}
            >
              {remove.label}
            </Button>
          )}
        </Inline>
      </Stack>
    </Card>
  );
}
