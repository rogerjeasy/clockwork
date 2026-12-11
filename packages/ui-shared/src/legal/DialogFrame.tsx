import Heading from '@atlaskit/heading';
import { Box, Stack } from '@atlaskit/primitives/compiled';
import { cssMap } from '@atlaskit/css';
import { token } from '@atlaskit/tokens';
import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { focusIfAllowed } from '../a11y/focus';

const styles = cssMap({
  // Fills the Forge modal: the content scrolls and the actions stay in view.
  page: {
    display: 'flex',
    flexDirection: 'column',
    height: '100vh',
    minWidth: '0',
  },
  // Positioned, so visually hidden text inside (absolutely positioned, such as
  // a field's live "characters remaining") stays in this scroller; otherwise
  // it is placed against the page, which then scrolls too and a wheel past
  // the content's end moves the whole form off its pinned buttons.
  body: {
    position: 'relative',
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
  // Focused on open, where the modal's iframe allows it, so the title is
  // announced; it is not a control, so no ring.
  title: { outlineStyle: 'none' },
});

export interface DialogFrameProps {
  readonly title: string;
  /** Escape closes, unless something is in progress. */
  readonly onClose: () => void;
  readonly busy?: boolean;
  /** Makes the frame a form; Enter in a field submits. */
  readonly onSubmit?: () => void;
  /** Pinned below the scrolling content. */
  readonly footer: ReactNode;
  readonly children: ReactNode;
}

/**
 * The frame of every dialog in a Forge modal (docs/standards/ui.md): the title
 * announced first, the content scrolling above pinned actions, and Escape
 * handled here, since keys typed in the modal never reach the Jira page.
 */
export function DialogFrame(props: DialogFrameProps) {
  const titleId = useId();
  const heading = useRef<HTMLDivElement>(null);
  // A fresh Forge modal has seen no user gesture, so Jira's iframe refuses the
  // focus; the dialog is still named by its title (aria-labelledby).
  useEffect(() => {
    focusIfAllowed(heading.current);
  }, []);
  return (
    <Box
      as={props.onSubmit ? 'form' : 'div'}
      aria-labelledby={titleId}
      xcss={styles.page}
      {...(props.onSubmit && {
        onSubmit: (event: { preventDefault: () => void }) => {
          event.preventDefault();
          props.onSubmit?.();
        },
      })}
      // An open menu inside the frame claims Escape first by preventing default.
      onKeyDown={(event: KeyboardEvent<HTMLElement>) => {
        if (event.key === 'Escape' && !event.defaultPrevented && props.busy !== true)
          props.onClose();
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
        </Stack>
      </Box>
      <Box as="footer" xcss={styles.footer}>
        {props.footer}
      </Box>
    </Box>
  );
}
