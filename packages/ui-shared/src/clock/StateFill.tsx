import { cssMap, cx } from '@atlaskit/css';
import { Box } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import { STATE_PRESENTATION, TONE_ICON_COLOR, type DisplayState } from './statePresentation';

// A tone's subtle surface edged in its border colour: the bold fills of the
// meter would leave the state icon without contrast on top of them.
const fill = cssMap({
  root: {
    display: 'flex',
    alignItems: 'center',
    flexGrow: 1,
    minWidth: '0',
    // A 24 px target with its button (WCAG 2.2 AA).
    minHeight: '1.5rem',
    paddingInline: token('space.050'),
    borderRadius: token('radius.small'),
    borderWidth: token('border.width'),
    borderStyle: 'solid',
    overflow: 'hidden',
  },
  neutral: {
    backgroundColor: token('color.background.neutral'),
    borderColor: token('color.border.bold'),
  },
  information: {
    backgroundColor: token('color.background.information'),
    borderColor: token('color.border.information'),
  },
  warning: {
    backgroundColor: token('color.background.warning'),
    borderColor: token('color.border.warning'),
  },
  danger: {
    backgroundColor: token('color.background.danger'),
    borderColor: token('color.border.danger'),
  },
  success: {
    backgroundColor: token('color.background.success'),
    borderColor: token('color.border.success'),
  },
  discovery: {
    backgroundColor: token('color.background.discovery'),
    borderColor: token('color.border.discovery'),
  },
});

/**
 * A state's colour and icon as a filled span, such as a bar on the obligation
 * timeline. Decorative: the control around it names the obligation and its state.
 */
export function StateFill({ state }: { readonly state: DisplayState }) {
  const { Icon, tone } = STATE_PRESENTATION[state];
  return (
    <Box xcss={cx(fill.root, fill[tone])}>
      <Icon label="" color={TONE_ICON_COLOR[tone]} size="small" />
    </Box>
  );
}
