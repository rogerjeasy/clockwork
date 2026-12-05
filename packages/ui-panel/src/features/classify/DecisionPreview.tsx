import { Stack, Text } from '@atlaskit/primitives/compiled';
import type { ClassifyView } from '@clockwork/shared';
import { formatDual, fromEpochMs } from '@clockwork/shared/time';
import { usePlatform, usePlatformContext } from '@clockwork/ui-shared';
import { CLASSIFY_COPY } from '../../copy';
import { verdictText } from './format';

const C = CLASSIFY_COPY;

type Start = ClassifyView['regimes'][number]['outcomes'][number]['starts'][number];

/**
 * What the decision dialog shows from the Classify tab (F2 D11, D12): the
 * checklist's assessment and the clocks the chosen outcome starts.
 */
export function DecisionPreview(props: {
  readonly classify: ClassifyView;
  readonly regimeId: string;
  readonly outcome: string;
  /** The entities ticked in the dialog: only their clocks start. */
  readonly entityIds: readonly string[];
  /** The stated time clocks would run from (ADR-42), once one is entered. */
  readonly statedAt?: string | null;
}) {
  const { timezone: zone } = usePlatformContext();
  const platform = usePlatform();
  const regime = props.classify.regimes.find((r) => r.regimeId === props.regimeId);
  if (!regime) return null;
  // With several entities in scope, each line says whose it is.
  const several = regime.assessments.length > 1;
  const forEntity = (id: string, text: string) =>
    several
      ? C.forEntity(props.classify.entities.find((entity) => entity.id === id)?.name ?? id, text)
      : text;
  // A clock from a stated time is counted from the time entered: the preview
  // evaluated "now", which is only the latest the deadline can be (ADR-42).
  const startText = (start: Start, statedAt: string | null) => {
    const { stated } = start;
    if (!stated) return C.startLine(start.label, start.counterpart, formatDual(start.dueAt, zone));
    if (statedAt === null || stated.hours === null) {
      return C.startStated(
        start.label,
        start.counterpart,
        stated.hours,
        formatDual(start.dueAt, zone),
      );
    }
    const due = Date.parse(statedAt) + stated.hours * 3_600_000;
    const text = formatDual(fromEpochMs(due), zone);
    return due <= platform.now()
      ? C.startPassed(start.label, start.counterpart, text)
      : C.startLine(start.label, start.counterpart, text);
  };
  const starts = (regime.outcomes.find((o) => o.id === props.outcome)?.starts ?? []).filter(
    (start) => props.entityIds.includes(start.entityId),
  );
  return (
    <Stack space="space.100">
      <Stack space="space.025">
        <Text size="small" weight="medium">
          {C.checklist}
        </Text>
        {regime.assessments.map((assessment) => (
          <Text key={assessment.entityId} size="small">
            {forEntity(assessment.entityId, verdictText(regime, assessment))}
          </Text>
        ))}
      </Stack>
      {props.outcome !== '' && (
        <Stack space="space.025">
          <Text size="small" weight="medium">
            {C.starts}
          </Text>
          {starts.length === 0 ? (
            <Text size="small">{C.startsNothing}</Text>
          ) : (
            starts.map((start) => (
              <Text key={start.obligationKey} size="small">
                {forEntity(start.entityId, startText(start, props.statedAt ?? null))}
              </Text>
            ))
          )}
        </Stack>
      )}
    </Stack>
  );
}
