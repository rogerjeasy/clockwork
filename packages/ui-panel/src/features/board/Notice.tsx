import { Box } from '@atlaskit/primitives/compiled';
import SectionMessage, { SectionMessageAction } from '@atlaskit/section-message';
import { Text } from '@atlaskit/primitives/compiled';
import { useEffect, useRef } from 'react';
import { PANEL_COPY } from '../../copy';

/**
 * The result of a legal action. It is a status region and takes focus when it
 * appears: the button that opened the dialog may be gone (a decided row loses
 * "Decide"), so keyboard and screen-reader users land on what happened.
 */
export function Notice({ text, onDismiss }: { text: string; onDismiss: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, [text]);
  return (
    <Box ref={ref} tabIndex={-1} role="status">
      <SectionMessage
        appearance="success"
        actions={
          <SectionMessageAction onClick={onDismiss}>{PANEL_COPY.done.dismiss}</SectionMessageAction>
        }
      >
        <Text as="p">{text}</Text>
      </SectionMessage>
    </Box>
  );
}
