import Lozenge from '@atlaskit/lozenge';
import { CRITICALITY_LABELS, type Criticality } from '@clockwork/shared/impact';

/**
 * Marks a service that supports a critical or important function (DORA Art.
 * 3(22)). Neutral, not a clock-state colour: criticality is a fact about
 * the service, not an alarm.
 */
export function CriticalityLozenge({ criticality }: { readonly criticality: Criticality }) {
  if (criticality === 'standard') return null;
  return <Lozenge>{CRITICALITY_LABELS[criticality]}</Lozenge>;
}
