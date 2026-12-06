import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import Heading from '@atlaskit/heading';
import { Anchor, Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import type { OutputOf } from '@clockwork/shared';
import type { Regime, RegimeObligation } from '@clockwork/shared/rules';
import {
  Card,
  COPY,
  DegradedBanner,
  focusIfAllowed,
  LoadingSkeleton,
  QueryBoundary,
  useQuery,
} from '@clockwork/ui-shared';
import { useEffect, useRef, useState } from 'react';
import { REGIMES_COPY } from '../../copy';
import {
  appliesOnly,
  clockNotes,
  counterpartText,
  describeClock,
  describePredicate,
  requiredWhen,
  roleNames,
  thresholds,
  ruleOf,
} from './describe';
import { Section, Source } from './RegimeParts';
import { hereText } from './RegimesPage';

const C = REGIMES_COPY;

const styles = cssMap({
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: token('space.050'),
    paddingInlineStart: token('space.0'),
    marginBlock: token('space.0'),
    listStyle: 'none',
  },
  text: { minWidth: '0', overflowWrap: 'anywhere' },
  // Indentation by nesting depth: each level is one step in from its group.
  depth1: { paddingInlineStart: token('space.200') },
  depth2: { paddingInlineStart: token('space.400') },
  depth3: { paddingInlineStart: token('space.600') },
  // The rule document wraps rather than scrolling the page sideways.
  json: {
    font: token('font.code'),
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    marginBlock: token('space.0'),
    paddingBlock: token('space.150'),
    paddingInline: token('space.150'),
    borderRadius: token('radius.medium'),
    backgroundColor: token('color.background.neutral'),
  },
});
const DEPTHS = [undefined, styles.depth1, styles.depth2, styles.depth3] as const;

type Detail = OutputOf<'v2.regimes.get'>;

/** One regime in plain words (F1.3 L2), with its rule document a click away (L4). */
export function RegimeDetail(props: { readonly id: string; readonly onBack: () => void }) {
  const query = useQuery('v2.regimes.get', { id: props.id });
  return (
    <Stack space="space.200">
      <Inline>
        <Button appearance="subtle" onClick={props.onBack}>
          {C.back}
        </Button>
      </Inline>
      <QueryBoundary query={query} loading={<LoadingSkeleton lines={4} />}>
        {(detail) => {
          const regime = ruleOf(detail.document);
          return regime ? (
            <Rule detail={detail} regime={regime} />
          ) : (
            <DegradedBanner title={C.unreadable.title} body={C.unreadable.body} />
          );
        }}
      </QueryBoundary>
    </Stack>
  );
}

function Rule({ detail, regime }: { readonly detail: Detail; readonly regime: Regime }) {
  const [json, setJson] = useState(false);
  // Opening a regime moves focus to its name, as the list that held the button is gone.
  const title = useRef<HTMLDivElement>(null);
  useEffect(() => {
    focusIfAllowed(title.current);
  }, []);
  const checklist = regime.trigger.checklist;
  return (
    <Stack space="space.200">
      <Box ref={title} tabIndex={-1}>
        <Stack space="space.050">
          <Heading size="medium" as="h2">
            {regime.name}
          </Heading>
          <Text as="p" size="small" color="color.text.subtle">
            {`${regime.short_name} · ${regime.jurisdiction} · ${C.columns.version} ${regime.version} · ${
              regime.pending
                ? COPY.regime.pending
                : regime.effective_to === null
                  ? C.since(regime.effective_from)
                  : C.between(regime.effective_from, regime.effective_to)
            }`}
          </Text>
          {regime.pending && (
            <Box xcss={styles.text}>
              <Text as="p">
                {regime.pending.text} <Source regime={regime} id={regime.pending.citation} />
              </Text>
            </Box>
          )}
          {hereText(detail.here, detail).map((line) => (
            <Text key={line} as="p">
              {line}
            </Text>
          ))}
        </Stack>
      </Box>
      <Section title={C.sections.applies}>
        <Box as="ul" xcss={styles.list}>
          {describePredicate(regime.applicability).map((line, index) => (
            <Box
              as="li"
              key={`${String(index)}-${line.text}`}
              xcss={DEPTHS[Math.min(line.depth, 3)]}
            >
              <Box xcss={styles.text}>
                <Text as="span" size="small">
                  {line.text}
                </Text>
              </Box>
            </Box>
          ))}
        </Box>
      </Section>
      <Section title={C.sections.decision}>
        <Text as="p">{C.decidedAs(C.decisionKinds[regime.trigger.decision_kind])}</Text>
        <Box as="ul" xcss={styles.list}>
          {regime.trigger.outcomes.map((outcome) => (
            <Box as="li" key={outcome.id}>
              <Text as="span" size="small">
                {`${outcome.label}: ${outcome.notifiable ? C.notifiable : C.notNotifiable}`}
              </Text>
            </Box>
          ))}
        </Box>
        {regime.trigger.event_time && (
          <Text as="p" size="small">
            {C.eventTime(regime.trigger.event_time.label)}{' '}
            <Source regime={regime} id={regime.trigger.event_time.citation} />
          </Text>
        )}
      </Section>
      <Section title={C.sections.tests}>
        {checklist === undefined ? (
          <Text as="p">{C.noTests}</Text>
        ) : (
          <Stack space="space.100">
            <Text as="p">{checklist.rule === undefined ? C.judgement : C.rule}</Text>
            {checklist.reading !== undefined && (
              <Text as="p" size="small">
                {C.reading(checklist.reading)}
              </Text>
            )}
            <Box as="ul" xcss={styles.list}>
              {checklist.tests.map((test) => (
                <Box as="li" key={test.id} xcss={styles.text}>
                  <Text as="span" size="small">
                    {test.label}
                  </Text>{' '}
                  <Source regime={regime} id={test.citation} />
                </Box>
              ))}
            </Box>
          </Stack>
        )}
      </Section>
      <Section title={C.sections.notices}>
        {regime.obligations.length === 0 ? (
          <Text as="p">{C.noNotices}</Text>
        ) : (
          <Stack space="space.150">
            {regime.obligations.map((obligation) => (
              <Notice key={obligation.kind} regime={regime} obligation={obligation} />
            ))}
          </Stack>
        )}
      </Section>
      {regime.obligations.length > 0 && (
        <Section title={C.sections.escalation}>
          <Text as="p">{C.escalation(thresholds(regime))}</Text>
        </Section>
      )}
      <Section title={C.sections.sources}>
        <Box as="ul" xcss={styles.list}>
          {regime.citations.map((source) => (
            <Box as="li" key={source.id} xcss={styles.text}>
              <Anchor href={source.url} target="_blank">
                {source.ref}
              </Anchor>
            </Box>
          ))}
        </Box>
      </Section>
      <Section title={C.sections.json}>
        <Stack space="space.100">
          <Inline>
            <Button
              aria-expanded={json}
              onClick={() => {
                setJson(!json);
              }}
            >
              {json ? C.hideJson : C.showJson}
            </Button>
          </Inline>
          {json && (
            <Stack space="space.050">
              <Text as="p" size="small">
                {C.jsonHelp(regime.version)}
              </Text>
              <Box as="pre" xcss={styles.json}>
                {JSON.stringify(regime, null, 2)}
              </Box>
            </Stack>
          )}
        </Stack>
      </Section>
    </Stack>
  );
}

/** One notice of a regime: to whom, when, who owns and approves it, and its clocks. */
function Notice({
  regime,
  obligation,
}: {
  readonly regime: Regime;
  readonly obligation: RegimeObligation;
}) {
  const relief = obligation.closed_day_relief;
  return (
    <Card label={obligation.label}>
      <Stack space="space.100">
        <Heading size="xsmall" as="h4">
          {obligation.label}
        </Heading>
        <Box as="ul" xcss={styles.list}>
          {[
            C.notice.to(counterpartText(obligation, regime)),
            requiredWhen(obligation, regime),
            C.notice.owner(roleNames([obligation.owner_role])[0] ?? ''),
            C.notice.approvals(roleNames(obligation.approvals)),
            appliesOnly(obligation),
          ]
            .filter((line) => line !== null)
            .map((line) => (
              <Box as="li" key={line} xcss={styles.text}>
                <Text as="span" size="small">
                  {line}
                </Text>
              </Box>
            ))}
        </Box>
        <Box as="ul" xcss={styles.list}>
          {obligation.clocks.map((clock) => (
            <Box as="li" key={clock.id} xcss={styles.text}>
              <Stack space="space.025">
                <Text as="span" weight="medium">
                  {describeClock(clock, regime)} <Source regime={regime} id={clock.citation} />
                </Text>
                {clockNotes(clock).map((note) => (
                  <Text key={note} as="span" size="small" color="color.text.subtle">
                    {note}
                  </Text>
                ))}
              </Stack>
            </Box>
          ))}
        </Box>
        {obligation.clocks.length > 1 && (
          <Text as="p" size="small">
            {C.clock.earliest}
          </Text>
        )}
        {relief && (
          <Box xcss={styles.text}>
            <Text as="p" size="small">
              {C.relief(relief.until)} <Source regime={regime} id={relief.citation} />
            </Text>
            {relief.unless && (
              <Text as="p" size="small" color="color.text.subtle">
                {`${C.reliefExcept} ${describePredicate(relief.unless)
                  .map((line) => line.text)
                  .join(' ')}`}
              </Text>
            )}
          </Box>
        )}
      </Stack>
    </Card>
  );
}
