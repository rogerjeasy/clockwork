import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import Lozenge, { type ThemeAppearance } from '@atlaskit/lozenge';
import { Anchor, Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import type { ClassifyView } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import { token } from '@atlaskit/tokens';
import { Card, usePlatformContext } from '@clockwork/ui-shared';
import { useId, useState } from 'react';
import { CLASSIFY_COPY } from '../../copy';
import { definitionOf, knownKeys, outcomeLabel, verdictText, type KnownFactKey } from './format';

const C = CLASSIFY_COPY;

type Regime = ClassifyView['regimes'][number];
type Assessment = Regime['assessments'][number];

// Text always names the status; the colour only echoes it (DESIGN.md §8).
const VERDICT_APPEARANCE: Record<Assessment['verdict'], ThemeAppearance> = {
  met: 'moved',
  not_met: 'default',
  unknown: 'new',
  judgement: 'inprogress',
};
const STATUS_APPEARANCE: Record<Assessment['tests'][number]['status'], ThemeAppearance> = {
  met: 'moved',
  not_met: 'default',
  unknown: 'new',
  not_applicable: 'default',
};
const SHOWN_FACTS = 5;

const styles = cssMap({
  // The list lays itself out: a wrapper between <ul> and <li> breaks list semantics.
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: token('space.075'),
    margin: '0',
    paddingInlineStart: '0',
    listStyleType: 'none',
    minWidth: '0',
  },
  text: { minWidth: '0', overflowWrap: 'anywhere' },
  // A lozenge truncates when squeezed; its word must stay whole.
  mark: { flexShrink: 0 },
});

export interface RegimeCardProps {
  readonly regime: Regime;
  readonly view: ClassifyView;
  readonly onEnterFact: (fact: KnownFactKey) => void;
  readonly onDecide: (regime: Regime, outcome: string | null) => void;
}

function AssessmentBlock(
  props: RegimeCardProps & {
    readonly assessment: Assessment;
    /** The entities this assessment covers, when it is shared or the regime has several. */
    readonly entityNames: string | null;
  },
) {
  const { regime, assessment, view } = props;
  const [allFacts, setAllFacts] = useState(false);
  const factsId = useId();
  const [tests, setTests] = useState(false);
  const missing = knownKeys(assessment.missingFacts);
  const facts = allFacts ? missing : missing.slice(0, SHOWN_FACTS);
  const hidden = missing.length - facts.length;
  return (
    <Stack space="space.100">
      {props.entityNames !== null && <Text weight="medium">{props.entityNames}</Text>}
      <Inline space="space.075" alignBlock="start">
        <Box xcss={styles.mark}>
          <Lozenge appearance={VERDICT_APPEARANCE[assessment.verdict]}>
            {C.verdictShort[assessment.verdict]}
          </Lozenge>
        </Box>
        <Box xcss={styles.text}>
          <Text>{verdictText(regime, assessment)}</Text>
        </Box>
      </Inline>
      {assessment.pointsTowards.map((point) => (
        <Text key={point.testId} size="small">
          {C.pointsTowards(outcomeLabel(regime, point.outcome))}
        </Text>
      ))}
      <Box>
        <Button
          appearance="subtle"
          spacing="compact"
          aria-expanded={tests}
          onClick={() => {
            setTests((open) => !open);
          }}
        >
          {tests ? C.hideTests : C.showTests(assessment.tests.length)}
        </Button>
      </Box>
      {tests && (
        <Box as="ul" xcss={styles.list}>
          {assessment.tests.map((result) => {
            const test = regime.tests.find((candidate) => candidate.id === result.id);
            if (!test) return null;
            return (
              <Box as="li" key={result.id} xcss={styles.text}>
                <Inline space="space.075" alignBlock="start">
                  <Lozenge appearance={STATUS_APPEARANCE[result.status]}>
                    {C.status[result.status]}
                  </Lozenge>
                  <Stack space="space.025">
                    <Text size="small">{test.label}</Text>
                    <Anchor href={test.citation.url} target="_blank">
                      {test.citation.ref}
                    </Anchor>
                  </Stack>
                </Inline>
              </Box>
            );
          })}
        </Box>
      )}
      {missing.length > 0 && (
        <Stack space="space.075">
          <Text size="small" weight="medium" id={factsId}>
            {assessment.verdict === 'judgement' ? C.factors : C.factsNeeded}
          </Text>
          {/* The fact is named in text, not inside its button: a button cuts a long
              name off ("Enter Data compromised by susp…") where text wraps. */}
          <Box as="ul" aria-labelledby={factsId} xcss={styles.list}>
            {facts.map((fact) => {
              const label = definitionOf(fact.path).label;
              return (
                <Box as="li" key={`${fact.entityId ?? ''}|${fact.path}`} xcss={styles.text}>
                  <Inline space="space.100" alignBlock="center" spread="space-between">
                    <Box xcss={styles.text}>
                      <Text size="small">{label}</Text>
                    </Box>
                    {view.access.canEnterFacts && (
                      <Box xcss={styles.mark}>
                        <Button
                          spacing="compact"
                          aria-label={C.enter(label)}
                          onClick={() => {
                            props.onEnterFact(fact);
                          }}
                        >
                          {C.enterShort}
                        </Button>
                      </Box>
                    )}
                  </Inline>
                </Box>
              );
            })}
          </Box>
          {hidden > 0 && (
            <Box>
              <Button
                appearance="subtle"
                spacing="compact"
                onClick={() => {
                  setAllFacts(true);
                }}
              >
                {C.moreNeeded(hidden)}
              </Button>
            </Box>
          )}
        </Stack>
      )}
    </Stack>
  );
}

/**
 * Assessments that read the same for several entities (incident-wide facts
 * only, as for GDPR) are shown once, naming every entity they cover.
 */
function mergedAssessments(regime: Regime) {
  const groups = new Map<string, { assessment: Assessment; entityIds: string[] }>();
  for (const assessment of regime.assessments) {
    const signature = JSON.stringify({
      verdict: assessment.verdict,
      suggested: assessment.suggestedOutcome,
      points: assessment.pointsTowards,
      tests: assessment.tests.map((test) => test.status),
      missing: assessment.missingFacts,
    });
    const group = groups.get(signature);
    if (group) group.entityIds.push(assessment.entityId);
    else groups.set(signature, { assessment, entityIds: [assessment.entityId] });
  }
  return [...groups.values()];
}

/** One regime's checklist, per affected entity, with the decision and its actions (DESIGN.md S3). */
export function RegimeCard(props: RegimeCardProps) {
  const { regime, view } = props;
  const { timezone: zone } = usePlatformContext();
  const [notes, setNotes] = useState(false);
  const decider = view.access.decisionKinds.includes(regime.decisionKind);
  const suggested =
    regime.assessments.length === 1 ? (regime.assessments[0]?.suggestedOutcome ?? null) : null;
  const name = (accountId: string) =>
    view.people.find((person) => person.accountId === accountId)?.displayName ?? accountId;
  const hasNotes = regime.reading !== null || regime.notes.length > 0;
  return (
    <Card label={regime.name}>
      <Stack space="space.150">
        <Stack space="space.025">
          <Text weight="bold">{regime.name}</Text>
          <Text size="small" color="color.text.subtle">
            {C.rulesVersion(regime.version)}
          </Text>
          <Text size="small" color="color.text.subtle">
            {C.assessmentNote}
          </Text>
        </Stack>
        {regime.decision && (
          <Text size="small" weight="medium">
            {C.decided(
              outcomeLabel(regime, regime.decision.outcome),
              formatDual(regime.decision.decidedAt, zone),
              name(regime.decision.decidedBy),
            )}
          </Text>
        )}
        {mergedAssessments(regime).map(({ assessment, entityIds }) => (
          <AssessmentBlock
            key={assessment.entityId}
            {...props}
            assessment={assessment}
            entityNames={
              regime.assessments.length > 1
                ? C.forEntities(
                    entityIds
                      .map((id) => view.entities.find((e) => e.id === id)?.name ?? id)
                      .join(', '),
                  )
                : null
            }
          />
        ))}
        {hasNotes && (
          <Box>
            <Button
              appearance="subtle"
              spacing="compact"
              aria-expanded={notes}
              onClick={() => {
                setNotes((open) => !open);
              }}
            >
              {notes ? C.hideNotes : C.showNotes}
            </Button>
          </Box>
        )}
        {notes && (
          <Stack space="space.075">
            {regime.reading && <Text size="small">{`${C.reading}: ${regime.reading}`}</Text>}
            {regime.notes.map((note) => (
              <Stack key={note.text} space="space.025">
                <Text size="small">{note.text}</Text>
                <Anchor href={note.citation.url} target="_blank">
                  {note.citation.ref}
                </Anchor>
              </Stack>
            ))}
          </Stack>
        )}
        {decider && (
          <Box>
            <Button
              appearance={suggested === null ? 'default' : 'primary'}
              onClick={() => {
                props.onDecide(regime, suggested);
              }}
            >
              {C.recordDecision}
            </Button>
          </Box>
        )}
      </Stack>
    </Card>
  );
}
