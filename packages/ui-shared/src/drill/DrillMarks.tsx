import Lozenge from '@atlaskit/lozenge';
import { Text } from '@atlaskit/primitives/compiled';
import SectionMessage from '@atlaskit/section-message';
import { DRILL_COPY, type DrillMark } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import { COPY } from '../copy';

/** How a drill is marked wherever it shows (F10): one purple DRILL lozenge. */
export function DrillLozenge() {
  return <Lozenge appearance="new">{DRILL_COPY.marker}</Lozenge>;
}

/** The banner over a drill's incident: which scenario, how fast its clocks run, and that nothing is owed. */
export function DrillBanner({ drill, zone }: { readonly drill: DrillMark; readonly zone: string }) {
  const C = COPY.drill;
  return (
    <SectionMessage appearance="discovery" title={C.banner(drill.scenarioTitle)} headingLevel="h3">
      <Text as="p">{drill.ended ? C.ended : C.running(drill.compression)}</Text>
      {!drill.ended && (
        <Text as="p" size="small" color="color.text.subtle">
          {`${C.stopsAt}: ${formatDual(drill.stopsAt, zone)}`}
        </Text>
      )}
    </SectionMessage>
  );
}
