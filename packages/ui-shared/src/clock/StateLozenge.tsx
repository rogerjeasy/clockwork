import Lozenge from '@atlaskit/lozenge';
import { Inline } from '@atlaskit/primitives/compiled';
import { STATE_PRESENTATION, TONE_ICON_COLOR, type DisplayState } from './statePresentation';

/** A state as icon plus lozenge, so it reads without colour (DESIGN.md §8). */
export function StateLozenge({ state, count }: { state: DisplayState; count?: number }) {
  const { label, appearance, Icon, tone } = STATE_PRESENTATION[state];
  return (
    <Inline space="space.050" alignBlock="center">
      {/* Decorative: the lozenge text carries the meaning. */}
      <Icon label="" color={TONE_ICON_COLOR[tone]} size="small" />
      <Lozenge appearance={appearance}>
        {count === undefined ? label : `${String(count)} ${label}`}
      </Lozenge>
    </Inline>
  );
}
