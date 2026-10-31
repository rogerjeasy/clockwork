import CheckCircleIcon from '@atlaskit/icon/core/check-circle';
import StatusWarningIcon from '@atlaskit/icon/core/status-warning';
import { coreIcon, TONE_ICON_COLOR } from '../clock/statePresentation';

// Unwrapped once: the icons ship as CommonJS (see `coreIcon`).
const Ok = coreIcon(CheckCircleIcon);
const Missing = coreIcon(StatusWarningIcon);

/** A check when something is in place, a warning when it needs attention; the label says which. */
export function StatusIcon({ ok, label }: { readonly ok: boolean; readonly label: string }) {
  return ok ? (
    <Ok label={label} color={TONE_ICON_COLOR.success} />
  ) : (
    <Missing label={label} color={TONE_ICON_COLOR.warning} />
  );
}
