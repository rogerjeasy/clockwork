import CalendarIcon from '@atlaskit/icon/core/calendar';
import CheckCircleIcon from '@atlaskit/icon/core/check-circle';
import CheckMarkIcon from '@atlaskit/icon/core/check-mark';
import ClockIcon from '@atlaskit/icon/core/clock';
import QuestionCircleIcon from '@atlaskit/icon/core/question-circle';
import RefreshIcon from '@atlaskit/icon/core/refresh';
import StatusErrorIcon from '@atlaskit/icon/core/status-error';
import StatusWarningIcon from '@atlaskit/icon/core/status-warning';
import StopwatchIcon from '@atlaskit/icon/core/stopwatch';
import TargetIcon from '@atlaskit/icon/core/target';
import VideoPauseIcon from '@atlaskit/icon/core/video-pause';
import type { ThemeAppearance } from '@atlaskit/lozenge';
import { token } from '@atlaskit/tokens';
import type { ObligationState } from '@clockwork/shared';
import { COPY } from '../copy';

/** A colour family shared by the lozenge, icon, progress bar and strip. */
export type Tone = 'neutral' | 'information' | 'warning' | 'danger' | 'success' | 'discovery';

/** A state as it is shown everywhere; `upcoming` is a regime not yet in force. */
export type DisplayState = ObligationState | 'upcoming';

type IconComponent = typeof ClockIcon;

/**
 * `@atlaskit/icon/core/*` ships CommonJS only. Our packages are ES modules, so
 * the production bundler imports them in Node interop mode, where the default
 * import is the whole `exports` object rather than the component (jsdom does
 * not, so unit tests cannot catch it). Unwrapping works in both modes.
 */
export function coreIcon(imported: IconComponent): IconComponent {
  const wrapped = imported as unknown as { default?: IconComponent };
  return typeof wrapped.default === 'function' ? wrapped.default : imported;
}

export interface StatePresentation {
  readonly label: string;
  readonly appearance: ThemeAppearance;
  readonly Icon: IconComponent;
  readonly tone: Tone;
}

// The one map of clock-state colours, icons and labels (docs/standards/ui.md).
// ADS lozenges: `new` is purple, `moved` is yellow, `inprogress` blue,
// `removed` red, `success` green. State is never shown by colour alone.
export const STATE_PRESENTATION: Record<DisplayState, StatePresentation> = {
  needs_decision: {
    label: COPY.state.needs_decision,
    appearance: 'new',
    Icon: coreIcon(QuestionCircleIcon),
    tone: 'discovery',
  },
  not_started: {
    label: COPY.state.not_started,
    appearance: 'default',
    Icon: coreIcon(ClockIcon),
    tone: 'neutral',
  },
  running: {
    label: COPY.state.running,
    appearance: 'inprogress',
    Icon: coreIcon(StopwatchIcon),
    tone: 'information',
  },
  due_soon: {
    label: COPY.state.due_soon,
    appearance: 'moved',
    Icon: coreIcon(StatusWarningIcon),
    tone: 'warning',
  },
  overdue: {
    label: COPY.state.overdue,
    appearance: 'removed',
    Icon: coreIcon(StatusErrorIcon),
    tone: 'danger',
  },
  paused: {
    label: COPY.state.paused,
    appearance: 'default',
    Icon: coreIcon(VideoPauseIcon),
    tone: 'neutral',
  },
  target: {
    label: COPY.state.target,
    appearance: 'inprogress',
    Icon: coreIcon(TargetIcon),
    tone: 'information',
  },
  target_passed: {
    label: COPY.state.target_passed,
    appearance: 'moved',
    Icon: coreIcon(TargetIcon),
    tone: 'warning',
  },
  submitted: {
    label: COPY.state.submitted,
    appearance: 'success',
    Icon: coreIcon(CheckCircleIcon),
    tone: 'success',
  },
  amended: {
    label: COPY.state.amended,
    appearance: 'inprogress',
    Icon: coreIcon(RefreshIcon),
    tone: 'information',
  },
  not_required: {
    label: COPY.state.not_required,
    appearance: 'default',
    Icon: coreIcon(CheckMarkIcon),
    tone: 'neutral',
  },
  upcoming: {
    label: COPY.state.upcoming,
    appearance: 'default',
    Icon: coreIcon(CalendarIcon),
    tone: 'neutral',
  },
};

/** The icon colour of each tone; the one place tones meet tokens. */
export const TONE_ICON_COLOR = {
  neutral: token('color.icon.subtle'),
  information: token('color.icon.information'),
  warning: token('color.icon.warning'),
  danger: token('color.icon.danger'),
  success: token('color.icon.success'),
  discovery: token('color.icon.discovery'),
} as const satisfies Record<Tone, string>;
