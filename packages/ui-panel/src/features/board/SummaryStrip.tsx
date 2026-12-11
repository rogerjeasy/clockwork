import Button from '@atlaskit/button/new';
import { cssMap, cx } from '@atlaskit/css';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import VisuallyHidden from '@atlaskit/visually-hidden';
import { ROLE_LABELS, type Board } from '@clockwork/shared';
import type { ReactNode } from 'react';
import { formatDual } from '@clockwork/shared/time';
import {
  countdownText,
  StateLozenge,
  STATE_PRESENTATION,
  usePlatformContext,
} from '@clockwork/ui-shared';
import { PANEL_COPY } from '../../copy';
import { listOf, titleOf, counterpartName } from './format';
import { isFirm, latestDecision, nextDeadline, stateCounts, type Row } from './model';

const C = { ...PANEL_COPY.strip, live: PANEL_COPY.live };

const styles = cssMap({
  strip: {
    paddingBlock: token('space.150'),
    paddingInline: token('space.150'),
    borderRadius: token('radius.medium'),
    borderWidth: token('border.width'),
    borderStyle: 'solid',
    minWidth: '0',
  },
  // Urgency shows as a thick coloured edge plus words and icons; the surface
  // stays neutral so secondary text keeps its contrast in both themes.
  neutral: {
    borderColor: token('color.border'),
    backgroundColor: token('color.background.neutral.subtle'),
  },
  warning: {
    borderColor: token('color.border'),
    borderInlineStartColor: token('color.border.warning'),
    borderInlineStartWidth: token('border.width.selected'),
    backgroundColor: token('color.background.neutral.subtle'),
  },
  danger: {
    borderColor: token('color.border'),
    borderInlineStartColor: token('color.border.danger'),
    borderInlineStartWidth: token('border.width.selected'),
    backgroundColor: token('color.background.neutral.subtle'),
  },
  text: { minWidth: '0', overflowWrap: 'anywhere' },
  countdown: { fontVariantNumeric: 'tabular-nums' },
});

/** Its tone follows the worst state on the board, shown in words as well as colour. */
function toneOf(rows: readonly Row[]) {
  if (rows.some((row) => row.state === 'overdue')) return 'danger';
  if (rows.some((row) => row.state === 'due_soon')) return 'warning';
  return 'neutral';
}

export interface SummaryStripProps {
  readonly board: Board;
  readonly rows: readonly Row[];
  readonly now: number;
  readonly zone: string;
  readonly onRecordDecision: () => void;
  readonly onAddObligation: () => void;
  /** The awareness line (F13), which reads its own signs. */
  readonly awareness?: ReactNode;
}

/**
 * "Are we fine?" in one glance (DESIGN.md S1): the next deadline, at most
 * three counts, the latest decision and the primary action.
 */
export function SummaryStrip(props: SummaryStripProps) {
  const { board, rows, now, zone } = props;
  const { locale } = usePlatformContext();
  const next = nextDeadline(rows);
  const decision = latestDecision(board);
  const counts = stateCounts(rows);
  const open = board.decisionsNeeded.length;
  const nextDue = next?.obligation.dueAt ?? null;
  // Before anything is decided, the question is the headline and the soonest
  // provisional deadline is the backstop under it (gap P1-1).
  const decideFirst =
    open > 0 && board.access.can.recordDecision && !rows.some(isFirm) && decision === undefined;
  // An undecided obligation is owed only if notifiable: the headline says so in its own words.
  const conditional = next?.obligation.awaitingDecision === true;
  const nextText =
    next && nextDue !== null && next.timing !== null
      ? {
          what: `${titleOf(next.obligation)} (${counterpartName(next.obligation.counterpart)})`,
          countdown: countdownText({ dueAt: nextDue, timing: next.timing, now }),
          headline: !conditional
            ? null
            : C.nextDecide(
                `${titleOf(next.obligation)} (${counterpartName(next.obligation.counterpart)})`,
                next.state === 'overdue'
                  ? C.overdueIfNotifiable
                  : countdownText({ dueAt: nextDue, timing: next.timing, now, ifNotifiable: true }),
              ),
        }
      : null;
  const headline = decideFirst
    ? C.decideFirst(open)
    : nextText !== null
      ? (nextText.headline ?? C.next(nextText.what, nextText.countdown))
      : rows.length === 0
        ? C.nothingYet
        : rows.every((row) => ['submitted', 'not_required'].includes(row.state))
          ? C.allMet
          : C.noneOpen;
  return (
    <Box xcss={cx(styles.strip, styles[toneOf(rows)])} as="section" aria-label={C.region}>
      <Stack space="space.100">
        <Box xcss={styles.text}>
          <Text as="p" weight="bold" size="large">
            <Box as="span" xcss={styles.countdown}>
              {headline}
            </Box>
          </Text>
        </Box>
        {decideFirst && (
          <Box>
            <Button appearance="primary" onClick={props.onRecordDecision}>
              {PANEL_COPY.actions.decideNow}
            </Button>
          </Box>
        )}
        {decideFirst && nextText !== null && nextDue !== null && (
          <Box xcss={styles.text}>
            <Text as="p" color="color.text.subtle">
              <Box as="span" xcss={styles.countdown}>
                {C.backstop(nextText.what, nextText.countdown)}
              </Box>
              {` · ${C.due(formatDual(nextDue, zone))}`}
            </Text>
          </Box>
        )}
        {!decideFirst && next && nextDue !== null && (
          <Text as="p" color="color.text.subtle">
            {C.due(formatDual(nextDue, zone))}
          </Text>
        )}
        {/* Announces when the next deadline changes state, not every minute. */}
        <VisuallyHidden role="status" aria-live="polite">
          {next
            ? C.live(titleOf(next.obligation), STATE_PRESENTATION[next.state].label, conditional)
            : ''}
        </VisuallyHidden>
        {counts.length > 0 && !decideFirst && (
          <Inline space="space.100" shouldWrap>
            {counts.map(({ state, count }) => (
              <StateLozenge key={state} state={state} count={count} />
            ))}
          </Inline>
        )}
        <Box xcss={styles.text}>
          <Text as="p" size="small" color="color.text.subtle">
            {decision
              ? C.confirmed(
                  decision.regimeShortName,
                  decision.outcomeLabel,
                  decision.decidedBy,
                  formatDual(decision.decidedAt, zone),
                )
              : props.awareness
                ? ''
                : C.awareness(formatDual(board.awareness.at, zone))}
            {open > 0 && !decideFirst
              ? `${decision || !props.awareness ? ' · ' : ''}${C.decisionsNeeded(open)}`
              : ''}
          </Text>
        </Box>
        {props.awareness}
        {(board.access.can.recordDecision || board.access.can.addManual) && (
          <Inline space="space.100" shouldWrap>
            {board.access.can.recordDecision && open > 0 && !decideFirst && (
              <Button appearance="primary" onClick={props.onRecordDecision}>
                {PANEL_COPY.actions.recordDecision}
              </Button>
            )}
            {board.access.can.addManual && (
              <Button appearance="subtle" onClick={props.onAddObligation}>
                {PANEL_COPY.actions.addObligation}
              </Button>
            )}
          </Inline>
        )}
        {board.access.source === 'project_admin' && (
          <Text as="p" size="small" color="color.text.subtlest">
            {PANEL_COPY.access.projectAdmin(
              listOf(
                board.access.roles.map((role) => ROLE_LABELS[role]),
                locale,
              ),
            )}
          </Text>
        )}
      </Stack>
    </Box>
  );
}
