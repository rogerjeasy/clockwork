import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import Lozenge, { type ThemeAppearance } from '@atlaskit/lozenge';
import { Anchor, Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import type { ClassifyView, RecurringView } from '@clockwork/shared';
import { isIncidentFactPath } from '@clockwork/shared/rules';
import { formatDual } from '@clockwork/shared/time';
import {
  Card,
  DegradedBanner,
  LoadingSkeleton,
  usePlatformContext,
  useQuery,
} from '@clockwork/ui-shared';
import { useState } from 'react';
import { CLASSIFY_COPY } from '../../copy';
import { definitionOf, formatValue } from './format';

const C = CLASSIFY_COPY;
const R = C.recurring;

type Regime = RecurringView['regimes'][number];
type Entity = Regime['entities'][number];
type Verdict = NonNullable<Entity['verdict']>;

// Text always names the verdict; the colour only echoes it (DESIGN.md §8).
const APPEARANCE: Record<Verdict, ThemeAppearance> = {
  met: 'moved',
  not_met: 'default',
  unknown: 'new',
  judgement: 'inprogress',
};

const styles = cssMap({
  // The list lays itself out: a wrapper between <ul> and <li> breaks list semantics.
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: token('space.050'),
    margin: '0',
    paddingInlineStart: '0',
    listStyleType: 'none',
    minWidth: '0',
  },
  text: { minWidth: '0', overflowWrap: 'anywhere' },
  // A lozenge truncates when squeezed; its word must stay whole.
  mark: { flexShrink: 0 },
});

export interface RecurringSectionProps {
  readonly view: ClassifyView;
  /** Opens the fact dialog for the apparent root cause. */
  readonly onEnterRootCause: () => void;
}

function togetherText(entity: Entity, regime: Regime): string {
  const count = entity.occurrences.length;
  switch (entity.verdict) {
    case 'met':
      return R.together.met(count, regime.outcomeLabel);
    case 'not_met':
      return R.together.not_met(count);
    default:
      return R.together.unknown(count);
  }
}

function Assessed(props: {
  readonly entity: Entity;
  readonly regime: Regime;
  readonly view: ClassifyView;
}) {
  const { entity, regime, view } = props;
  const { timezone: zone, locale } = usePlatformContext();
  const [facts, setFacts] = useState(false);
  const verdict = entity.verdict ?? 'unknown';
  const labels = view.regimes.find((candidate) => candidate.regimeId === regime.regimeId)?.tests;
  const met = entity.tests
    .filter((test) => test.status === 'met')
    .map((test) => labels?.find((label) => label.id === test.id)?.label ?? test.id);
  return (
    <Stack space="space.100">
      <Inline space="space.075" alignBlock="start">
        <Box xcss={styles.mark}>
          <Lozenge appearance={APPEARANCE[verdict]}>{C.verdictShort[verdict]}</Lozenge>
        </Box>
        <Box xcss={styles.text}>
          <Text>{togetherText(entity, regime)}</Text>
        </Box>
      </Inline>
      <Stack space="space.050">
        <Text size="small" weight="medium">
          {R.occurrences}
        </Text>
        <Box as="ul" xcss={styles.list}>
          {entity.occurrences.map((occurrence) => {
            const text = R.occurrence(
              occurrence.issueKey,
              formatDual(occurrence.awarenessAt, zone),
            );
            return (
              <Box as="li" key={occurrence.issueKey} xcss={styles.text}>
                <Text size="small">
                  {occurrence.issueKey === view.issueKey ? R.thisIncident(text) : text}
                </Text>
              </Box>
            );
          })}
        </Box>
      </Stack>
      {met.length > 0 && <Text size="small">{R.metTogether(met.join(', '))}</Text>}
      {entity.facts.length > 0 && (
        <Box>
          <Button
            appearance="subtle"
            spacing="compact"
            aria-expanded={facts}
            onClick={() => {
              setFacts((open) => !open);
            }}
          >
            {facts ? R.hideFacts : R.showFacts}
          </Button>
        </Box>
      )}
      {facts && (
        <Box as="ul" xcss={styles.list}>
          {entity.facts.flatMap((fact) => {
            const { path } = fact;
            if (!isIncidentFactPath(path)) return [];
            return [
              <Box as="li" key={`${fact.entityId ?? ''}|${path}`} xcss={styles.text}>
                <Text size="small">
                  {C.forEntity(
                    definitionOf(path).label,
                    formatValue(path, fact.value, fact.bound, locale),
                  )}
                </Text>
              </Box>,
            ];
          })}
        </Box>
      )}
    </Stack>
  );
}

function EntityBlock(props: {
  readonly entity: Entity;
  readonly regime: Regime;
  readonly view: ClassifyView;
  readonly named: boolean;
}) {
  const { entity, regime, view } = props;
  const { timezone: zone } = usePlatformContext();
  const name = view.entities.find((candidate) => candidate.id === entity.entityId)?.name;
  return (
    <Stack space="space.075">
      {props.named && <Text weight="medium">{C.forEntities(name ?? entity.entityId)}</Text>}
      {entity.status === 'excluded' && <Text size="small">{R.excluded}</Text>}
      {entity.status === 'major_alone' && <Text size="small">{R.majorAlone}</Text>}
      {entity.status === 'out_of_window' && (
        <Text size="small">{R.outOfWindow(regime.windowMonths)}</Text>
      )}
      {entity.status === 'too_few' && (
        <Text size="small">{R.tooFew(formatDual(regime.windowStart, zone))}</Text>
      )}
      {entity.status === 'assessed' && <Assessed entity={entity} regime={regime} view={view} />}
    </Stack>
  );
}

function RegimeBlock(props: RecurringSectionProps & { readonly regime: Regime }) {
  const { regime, view } = props;
  return (
    <Card label={R.title(regime.shortName)}>
      <Stack space="space.150">
        <Stack space="space.050">
          <Text weight="bold">{R.title(regime.shortName)}</Text>
          <Text size="small" color="color.text.subtle">
            {R.rule(regime.minOccurrences, regime.windowMonths, regime.outcomeLabel)}
          </Text>
          <Anchor href={regime.citation.url} target="_blank">
            {regime.citation.ref}
          </Anchor>
        </Stack>
        {regime.rootCause === null ? (
          <Stack space="space.075">
            <Text>{R.noRootCause}</Text>
            {view.access.canEnterFacts && (
              <Box>
                <Button onClick={props.onEnterRootCause}>{R.recordRootCause}</Button>
              </Box>
            )}
          </Stack>
        ) : (
          <Inline space="space.100" alignBlock="center" spread="space-between">
            <Box xcss={styles.text}>
              <Text weight="medium">{R.rootCause(regime.rootCause)}</Text>
            </Box>
            {view.access.canEnterFacts && (
              <Box xcss={styles.mark}>
                <Button
                  spacing="compact"
                  aria-label={R.editRootCause}
                  onClick={props.onEnterRootCause}
                >
                  {C.edit}
                </Button>
              </Box>
            )}
          </Inline>
        )}
        {regime.entities.map((entity) => (
          <EntityBlock
            key={entity.entityId}
            entity={entity}
            regime={regime}
            view={view}
            named={regime.entities.length > 1}
          />
        ))}
        {regime.entities.some((entity) => entity.status === 'assessed') && (
          <Text size="small" color="color.text.subtle">
            {R.note}
          </Text>
        )}
      </Stack>
    </Card>
  );
}

/**
 * Recurring incidents (ADR-54): this incident with earlier ones of the same
 * apparent root cause, assessed together. Read on its own, so a slow or
 * failed search never holds up the checklist above it.
 */
export function RecurringSection(props: RecurringSectionProps) {
  const { view } = props;
  // Read again when the facts or decisions change, not on every poll: it searches.
  const refresh = `${view.factsHash}|${view.regimes.map((r) => r.decision?.decidedAt ?? '').join()}`;
  const query = useQuery('v1.classify.recurring', {}, { refresh });
  if (query.status === 'loading') return <LoadingSkeleton lines={2} />;
  if (query.status === 'error')
    return <DegradedBanner title={R.failedTitle} body={query.error.message} />;
  const { data } = query;
  if (data.regimes.length === 0) return null;
  return (
    <Stack space="space.150">
      {data.regimes.map((regime) => (
        <RegimeBlock key={regime.regimeId} {...props} regime={regime} />
      ))}
      {data.capped && (
        <Text size="small" color="color.text.subtle">
          {R.capped}
        </Text>
      )}
    </Stack>
  );
}
