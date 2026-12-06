import Button from '@atlaskit/button/new';
import { cssMap, cx } from '@atlaskit/css';
import Heading from '@atlaskit/heading';
import { Box, Inline, Pressable, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import type { ReplayView } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import {
  LoadingSkeleton,
  QueryBoundary,
  StateLozenge,
  usePlatformContext,
  useQuery,
} from '@clockwork/ui-shared';
import { useState } from 'react';
import { EVIDENCE_TAB_COPY } from '../../copy';

const R = EVIDENCE_TAB_COPY.replay;
const styles = cssMap({
  frame: {
    borderWidth: token('border.width'),
    borderStyle: 'solid',
    borderColor: token('color.border'),
    borderRadius: token('radius.medium'),
    padding: token('space.150'),
    minWidth: '0',
  },
  strip: {
    paddingInlineStart: token('space.0'),
    marginBlock: token('space.0'),
    listStyle: 'none',
    display: 'flex',
    flexWrap: 'wrap',
    gap: token('space.050'),
  },
  dot: {
    minWidth: '24px',
    minHeight: '24px',
    paddingInline: token('space.050'),
    borderRadius: token('radius.small'),
    backgroundColor: token('color.background.neutral'),
    color: token('color.text.subtle'),
    font: token('font.body.small'),
    fontVariantNumeric: 'tabular-nums',
    '&:hover': { backgroundColor: token('color.background.neutral.hovered') },
  },
  current: {
    backgroundColor: token('color.background.selected.bold'),
    color: token('color.text.inverse'),
    '&:hover': { backgroundColor: token('color.background.selected.bold.hovered') },
  },
  clocks: {
    paddingInlineStart: token('space.0'),
    marginBlock: token('space.0'),
    listStyle: 'none',
  },
  clock: {
    paddingBlock: token('space.100'),
    borderBlockStartWidth: token('border.width'),
    borderBlockStartStyle: 'solid',
    borderBlockStartColor: token('color.border'),
    minWidth: '0',
    overflowWrap: 'anywhere',
  },
  changed: {
    borderInlineStartWidth: token('border.width.selected'),
    borderInlineStartStyle: 'solid',
    borderInlineStartColor: token('color.border.discovery'),
    paddingInlineStart: token('space.100'),
  },
});

type Step = ReplayView['steps'][number];

function changedKeys(step: Step, previous: Step | undefined): ReadonlySet<string> {
  const before = new Map(previous?.clocks.map((clock) => [clock.key, clock]) ?? []);
  return new Set(
    step.clocks
      .filter((clock) => {
        const was = before.get(clock.key);
        return was?.state !== clock.state || was.dueAt !== clock.dueAt;
      })
      .map((clock) => clock.key),
  );
}

function ReplayBody({ view }: { readonly view: ReplayView }) {
  const { timezone } = usePlatformContext();
  const [index, setIndex] = useState(view.steps.length - 1);
  const step = view.steps[index];
  if (!step) return null;
  const names = new Map(view.obligations.map((o) => [o.key, o]));
  const changed = changedKeys(step, view.steps[index - 1]);
  const total = view.steps.length;
  return (
    <Stack space="space.150">
      <Inline space="space.100" alignBlock="center" spread="space-between" shouldWrap>
        <Text as="p" weight="semibold">
          {R.step(index + 1, total)}
        </Text>
        <Inline space="space.050">
          <Button
            isDisabled={index === 0}
            onClick={() => {
              setIndex(index - 1);
            }}
          >
            {R.previous}
          </Button>
          <Button
            isDisabled={index === total - 1}
            onClick={() => {
              setIndex(index + 1);
            }}
          >
            {R.next}
          </Button>
        </Inline>
      </Inline>
      <Box as="ol" xcss={styles.strip} aria-label={R.steps}>
        {view.steps.map((s, i) => (
          <li key={s.seq}>
            <Pressable
              xcss={cx(styles.dot, i === index && styles.current)}
              aria-label={R.stepLabel(i + 1, s.title, formatDual(s.at, timezone))}
              aria-current={i === index ? 'step' : undefined}
              onClick={() => {
                setIndex(i);
              }}
            >
              {String(i + 1)}
            </Pressable>
          </li>
        ))}
      </Box>
      <Box role="status">
        <Stack space="space.050">
          <Text as="p" weight="semibold">
            {step.title}
          </Text>
          <Text as="p" size="small" color="color.text.subtle">
            {`${R.recorded} ${formatDual(step.at, timezone)} · ${R.awareness} ${formatDual(step.awarenessAt, timezone)}`}
          </Text>
        </Stack>
      </Box>
      <Stack space="space.050">
        <Heading size="xsmall" as="h4">
          {R.clocks}
        </Heading>
        {step.clocks.length === 0 ? (
          <Text as="p" color="color.text.subtle">
            {R.noClocks}
          </Text>
        ) : (
          <Box as="ul" xcss={styles.clocks}>
            {step.clocks.map((clock) => {
              const named = names.get(clock.key);
              const isChanged = changed.has(clock.key);
              return (
                <Box as="li" key={clock.key} xcss={cx(styles.clock, isChanged && styles.changed)}>
                  <Stack space="space.050">
                    <Inline space="space.100" alignBlock="center" shouldWrap>
                      <Text as="span" weight="medium">
                        {named?.title ?? clock.key}
                      </Text>
                      <StateLozenge state={clock.state} />
                      {isChanged && (
                        <Text as="span" size="small" color="color.text.discovery">
                          {R.changed}
                        </Text>
                      )}
                    </Inline>
                    <Text as="p" size="small" color="color.text.subtle">
                      {[
                        named?.entity && named.counterpart
                          ? R.owes(named.entity, named.counterpart)
                          : named?.counterpart,
                        clock.dueAt ? R.due(formatDual(clock.dueAt, timezone)) : R.noDue,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  </Stack>
                </Box>
              );
            })}
          </Box>
        )}
      </Stack>
      {view.omitted > 0 && (
        <Text as="p" size="small" color="color.text.subtle">
          {R.omitted(view.omitted)}
        </Text>
      )}
      <Text as="p" size="small" color="color.text.subtlest">
        {R.basis}
      </Text>
    </Stack>
  );
}

function ReplayLoader() {
  const query = useQuery('v1.evidence.replay', {});
  return (
    <QueryBoundary query={query} loading={<LoadingSkeleton lines={4} />}>
      {(view) => <ReplayBody view={view} />}
    </QueryBoundary>
  );
}

/** The supervisor's replay (F7.4): the clocks as they stood after each recorded event. */
export function Replay() {
  const [open, setOpen] = useState(false);
  return (
    <Box as="section" aria-label={R.region} xcss={styles.frame}>
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center" spread="space-between" shouldWrap>
          <Heading size="xsmall" as="h3">
            {R.heading}
          </Heading>
          <Button
            onClick={() => {
              setOpen(!open);
            }}
            aria-expanded={open}
          >
            {open ? R.close : R.open}
          </Button>
        </Inline>
        <Text as="p" size="small" color="color.text.subtle">
          {R.help}
        </Text>
        {open && <ReplayLoader />}
      </Stack>
    </Box>
  );
}
