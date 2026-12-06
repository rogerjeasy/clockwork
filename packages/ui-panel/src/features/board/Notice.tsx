import { cssMap } from '@atlaskit/css';
import { Box } from '@atlaskit/primitives/compiled';
import { keyframes } from '@compiled/react';
import SectionMessage, { SectionMessageAction } from '@atlaskit/section-message';
import { Text } from '@atlaskit/primitives/compiled';
import { focusIfAllowed } from '@clockwork/ui-shared';
import { useEffect, useRef } from 'react';
import { PANEL_COPY } from '../../copy';

// The result drops in, so a decision that starts clocks reads as a moment
// (gap P1-1). Reduced-motion users get it without movement.
const dropIn = keyframes({
  from: { opacity: 0, transform: 'translateY(-0.5rem)' },
  to: { opacity: 1, transform: 'none' },
});

const styles = cssMap({
  notice: {
    animationName: dropIn,
    animationDuration: '350ms',
    animationTimingFunction: 'cubic-bezier(0.2, 0, 0, 1)',
    '@media (prefers-reduced-motion: reduce)': { animationName: 'none' },
  },
});

/**
 * The result of a legal action. It is a status region, so its text is
 * announced, and it takes focus when the panel may move it: the button that
 * opened the dialog may be gone (a decided row loses "Decide"), so keyboard
 * users land on what happened. After a dialog the gesture was in the modal's
 * iframe, not the panel's, and Jira's iframe refuses the focus; the status
 * region still announces the result.
 */
export function Notice({ text, onDismiss }: { text: string; onDismiss: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    focusIfAllowed(ref.current);
  }, [text]);
  return (
    <Box ref={ref} tabIndex={-1} role="status" xcss={styles.notice}>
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
