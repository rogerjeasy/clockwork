import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import Lozenge from '@atlaskit/lozenge';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import type { ClassifyView, FactProposalView } from '@clockwork/shared';
import { usePlatformContext } from '@clockwork/ui-shared';
import { useState } from 'react';
import { CLASSIFY_COPY } from '../../copy';
import { FactProposalCard } from './FactProposalCard';
import {
  definitionOf,
  factKey,
  formatValue,
  knownFacts,
  sourceText,
  type KnownFact,
} from './format';

const C = CLASSIFY_COPY;

type Fact = KnownFact;

/** What a person does with an agent's proposal for a fact (ADR-49). */
export interface ProposalActions {
  readonly onAccept: (fact: Fact, proposal: FactProposalView) => Promise<void>;
  readonly onDismiss: (proposal: FactProposalView) => Promise<void>;
}

const styles = cssMap({
  // The list lays itself out: a wrapper between <ul> and <li> breaks list semantics.
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: token('space.100'),
    margin: '0',
    paddingInlineStart: '0',
    listStyleType: 'none',
    minWidth: '0',
  },
  item: { minWidth: '0', overflowWrap: 'anywhere' },
});

function FactRow(props: {
  readonly fact: Fact;
  readonly view: ClassifyView;
  readonly needed: boolean;
  readonly onEdit: (fact: Fact) => void;
  readonly proposal: FactProposalView | undefined;
  readonly actions: ProposalActions;
}) {
  const { fact, view, proposal } = props;
  const { timezone: zone, locale } = usePlatformContext();
  const { label } = definitionOf(fact.path);
  return (
    <Box as="li" xcss={styles.item}>
      <Stack space="space.075">
        <Inline space="space.100" alignBlock="start" spread="space-between" shouldWrap>
          <Stack space="space.025">
            <Inline space="space.075" alignBlock="center" shouldWrap>
              <Text weight="medium">{label}</Text>
              {props.needed && <Lozenge appearance="new">{C.needed}</Lozenge>}
            </Inline>
            <Text>{formatValue(fact.path, fact.value, fact.bound, locale)}</Text>
            <Text size="small" color="color.text.subtle">
              {sourceText(fact, view, zone)}
            </Text>
          </Stack>
          {view.access.canEnterFacts && (
            <Button
              spacing="compact"
              // Starts with the visible text, then says which fact (WCAG 2.5.3).
              aria-label={C.editFact(label)}
              onClick={() => {
                props.onEdit(fact);
              }}
            >
              {C.edit}
            </Button>
          )}
        </Inline>
        {proposal && (
          <FactProposalCard
            fact={fact}
            label={label}
            proposal={proposal}
            byName={
              view.people.find((p) => p.accountId === proposal.by)?.displayName ??
              C.proposal.someone
            }
            canAct={view.access.canEnterFacts}
            onAccept={(p) => props.actions.onAccept(fact, p)}
            onDismiss={props.actions.onDismiss}
          />
        )}
      </Stack>
    </Box>
  );
}

/**
 * Every fact the checklists read, the incident's first, then each entity's.
 * Known facts show; unknown ones fold away, since each card already asks for
 * the facts that could change its verdict.
 */
export function FactsSection(props: {
  readonly view: ClassifyView;
  readonly onEdit: (fact: Fact) => void;
  readonly proposals: ProposalActions;
}) {
  const { view } = props;
  const [all, setAll] = useState(false);
  // A fact with a waiting proposal always shows, so the proposal is never folded away.
  const proposalFor = (fact: Fact) => view.proposals?.find((p) => factKey(p) === factKey(fact));
  const needed = new Set(
    view.regimes.flatMap((regime) =>
      regime.assessments.flatMap((assessment) => assessment.missingFacts.map(factKey)),
    ),
  );
  const shown = (fact: Fact) => all || fact.value !== null || proposalFor(fact) !== undefined;
  const facts = knownFacts(view.facts);
  const hidden = facts.filter((fact) => !shown(fact)).length;
  const groups = [
    { id: 'incident', title: C.incident, facts: facts.filter((f) => f.entityId === null) },
    ...view.entities.map((entity) => ({
      id: entity.id,
      title: entity.name,
      facts: facts.filter((f) => f.entityId === entity.id),
    })),
  ].filter((group) => group.facts.some(shown));

  return (
    <Box as="section" aria-label={C.facts}>
      <Stack space="space.150">
        <Text weight="bold">{C.facts}</Text>
        {groups.map((group) => (
          <Stack key={group.id} space="space.075">
            <Text weight="medium" color="color.text.subtle">
              {group.title}
            </Text>
            <Box as="ul" xcss={styles.list}>
              {group.facts.filter(shown).map((fact) => (
                <FactRow
                  key={factKey(fact)}
                  fact={fact}
                  view={view}
                  needed={needed.has(factKey(fact))}
                  onEdit={props.onEdit}
                  proposal={proposalFor(fact)}
                  actions={props.proposals}
                />
              ))}
            </Box>
          </Stack>
        ))}
        {(hidden > 0 || all) && (
          <Box>
            <Button
              appearance="subtle"
              aria-expanded={all}
              onClick={() => {
                setAll((open) => !open);
              }}
            >
              {all ? C.showFewer : C.showMore(hidden)}
            </Button>
          </Box>
        )}
      </Stack>
    </Box>
  );
}
