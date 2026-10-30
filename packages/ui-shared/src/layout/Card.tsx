import { cssMap, cx } from '@atlaskit/css';
import { Box } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import type { ReactNode } from 'react';

const styles = cssMap({
  card: {
    paddingBlock: token('space.150'),
    paddingInline: token('space.150'),
    borderRadius: token('radius.medium'),
    borderWidth: token('border.width'),
    borderStyle: 'solid',
    borderColor: token('color.border'),
    backgroundColor: token('elevation.surface'),
    minWidth: '0',
  },
  quiet: { backgroundColor: token('color.background.neutral.subtle') },
});

export interface CardProps {
  /** Names the card for assistive technology, such as the obligation or contract it shows. */
  readonly label: string;
  /** For waiting, finished or secondary items, which recede. */
  readonly quiet?: boolean;
  readonly id?: string;
  /** Lets a link move focus to the card (`tabIndex=-1`). */
  readonly focusable?: boolean;
  readonly children: ReactNode;
}

/** One item in a list of cards: an obligation, a regime, a customer or a contract. */
export function Card(props: CardProps) {
  return (
    <Box
      as="article"
      aria-label={props.label}
      {...(props.id !== undefined && { id: props.id })}
      {...(props.focusable === true && { tabIndex: -1 })}
      xcss={cx(styles.card, props.quiet === true && styles.quiet)}
    >
      {props.children}
    </Box>
  );
}
