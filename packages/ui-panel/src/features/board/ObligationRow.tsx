import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import type { Board, BoardObligation, Role } from '@clockwork/shared';
import { approvalNeeds } from '@clockwork/shared/clock';
import { formatDual } from '@clockwork/shared/time';
import {
  Card,
  ClockExplanation,
  ClockProgress,
  COPY,
  countdownText,
  explainObligation,
  STATE_PRESENTATION,
  StateLozenge,
} from '@clockwork/ui-shared';
import { PANEL_COPY } from '../../copy';
import { counterpartName, nameOf, ownerOf, rowId, titleOf } from './format';
import type { Row } from './model';

const R = PANEL_COPY.row;

const styles = cssMap({
  text: { minWidth: '0', overflowWrap: 'anywhere' },
  countdown: { fontVariantNumeric: 'tabular-nums' },
  explanation: {
    paddingBlockStart: token('space.100'),
    borderBlockStartWidth: token('border.width'),
    borderBlockStartStyle: 'solid',
    borderBlockStartColor: token('color.border'),
  },
});

export interface ObligationRowProps {
  readonly row: Row;
  readonly board: Board;
  readonly now: number;
  readonly zone: string;
  readonly explained: boolean;
  readonly onToggleExplain: () => void;
  readonly onDecide: () => void;
  readonly onChangeDecision: () => void;
  readonly onExtend: () => void;
  readonly onPause: () => void;
  readonly onResume: () => void;
  readonly onRecordSubmission: () => void;
}

/** What waits, or why there is no countdown, in words. */
function statusNote({ row, board, zone }: ObligationRowProps): string | null {
  const { obligation, state } = row;
  if (obligation.submission) {
    const { submission } = obligation;
    return R.submitted(
      formatDual(submission.submittedAt, zone),
      PANEL_COPY.dialog.submission.channels[submission.channel],
      submission.reference,
      nameOf(board, submission.recordedBy),
    );
  }
  if (state === 'not_required' && obligation.decision)
    return R.notRequired(obligation.decision.outcomeLabel);
  if (obligation.missedBeforeDowngrade !== null) return R.missed;
  const pause = obligation.adjustments.activePause;
  if (state === 'paused' && pause) {
    const since = formatDual(pause.pausedAt, zone);
    // A law-enforcement delay ends by itself (164.412, ADR-41): say when.
    return pause.endsAt ? R.pausedUntil(since, formatDual(pause.endsAt, zone)) : R.paused(since);
  }
  if (obligation.dependsOn !== null) return R.startsWhen(obligation.dependsOn.replaceAll('_', ' '));
  if (obligation.dueAt === null && obligation.awaitingDecision) return R.awaitingAnchor;
  if (obligation.source.kind === 'manual') {
    return `${R.manual} · ${nameOf(board, obligation.source.createdBy)}`;
  }
  return null;
}

/** Who must approve the notice and who has, after the owner (F6 A9); empty when none must. */
function approvalText(board: Board, obligation: BoardObligation): string {
  const roles = (list: readonly Role[]) => list.map((role) => PANEL_COPY.roles[role]).join(', ');
  const needs = approvalNeeds(obligation);
  if (obligation.approvals.length === 0) return '';
  // A board from before approvals were tracked names the roles only.
  if (!needs) return ` · ${R.approvers(roles(obligation.approvals))}`;
  if (needs.version === null) return ` · ${R.needsApproval(roles(needs.missing))}`;
  if (needs.missing.length > 0) {
    return ` · ${COPY.approval.awaiting(roles(needs.missing), needs.version)}`;
  }
  const who = (obligation.approval?.approved ?? [])
    .map((a) => R.approvedBy(nameOf(board, a.by), PANEL_COPY.roles[a.role]))
    .join(', ');
  return ` · ${R.approved(who, needs.version)}`;
}

/** One obligation on the Clock Board (DESIGN.md S2). */
export function ObligationRow(props: ObligationRowProps) {
  const { row, board, now, zone } = props;
  const { obligation, state, timing } = row;
  const { can } = board.access;
  const entity = board.entities.find((candidate) => candidate.id === obligation.entityId);
  const owner = ownerOf(board, obligation);
  const note = statusNote(props);
  const unapproved = obligation.submission?.unapproved;
  const quiet = state === 'submitted' || state === 'not_required';
  // Closed-day relief only moves a deadline still to be met. Once the notice is
  // filed or no longer owed it is history, which "Explain" still tells.
  const finished = quiet || state === 'amended' || Boolean(obligation.submission);
  // Only a confirmed, still-open deadline can be extended or paused; the server
  // refuses the rest (provisional, finished, or missed before a downgrade).
  const confirmedDeadline =
    obligation.dueAt !== null &&
    !obligation.awaitingDecision &&
    obligation.missedBeforeDowngrade === null &&
    !quiet &&
    state !== 'not_started';
  const mayDecide =
    obligation.decisionKind !== null &&
    board.access.decisionKinds.includes(obligation.decisionKind);
  return (
    <Card id={rowId(obligation.key)} focusable label={titleOf(obligation)} quiet={quiet}>
      <Stack space="space.100">
        <Inline space="space.100" spread="space-between" alignBlock="start" shouldWrap>
          <Box xcss={styles.text}>
            <Stack space="space.025">
              <Text as="p" weight="medium">
                {titleOf(obligation)}
              </Text>
              <Text as="p" size="small" color="color.text.subtle">
                {[counterpartName(obligation.counterpart), entity?.name]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </Stack>
          </Box>
          <StateLozenge state={state} />
        </Inline>

        {obligation.dueAt !== null && obligation.startedAt !== null && timing !== null && (
          <Stack space="space.075">
            <Box xcss={styles.countdown}>
              <Text as="p" size="large" weight="bold">
                {countdownText({
                  dueAt: obligation.dueAt,
                  timing,
                  now,
                  ifNotifiable: obligation.awaitingDecision,
                })}
              </Text>
            </Box>
            <ClockProgress
              startedAt={obligation.startedAt}
              dueAt={obligation.dueAt}
              tone={STATE_PRESENTATION[state].tone}
              now={now}
              label={titleOf(obligation)}
            />
            <Box xcss={styles.text}>
              <Text as="p" size="small">
                {PANEL_COPY.strip.due(formatDual(obligation.dueAt, zone))}
              </Text>
            </Box>
          </Stack>
        )}

        {obligation.relief && !finished && (
          <Box xcss={styles.text}>
            <Text as="p" size="small" color="color.text.subtle">
              {R.relief(formatDual(obligation.relief.latestAt, zone))}
            </Text>
          </Box>
        )}
        {note !== null && (
          <Box xcss={styles.text}>
            <Text as="p" size="small" color="color.text.subtle">
              {note}
            </Text>
          </Box>
        )}
        {unapproved && (
          <Box xcss={styles.text}>
            <Text as="p" size="small">
              {R.filedUnapproved(
                unapproved.roles.map((role) => PANEL_COPY.roles[role]).join(' and '),
                unapproved.reason,
              )}
            </Text>
          </Box>
        )}
        {owner !== null && !quiet && (
          <Text as="p" size="small" color="color.text.subtle">
            {owner}
            {approvalText(board, obligation)}
          </Text>
        )}

        <Inline space="space.100" shouldWrap>
          {obligation.clocks.length > 0 && (
            <Button
              appearance="subtle"
              spacing="compact"
              onClick={props.onToggleExplain}
              aria-expanded={props.explained}
            >
              {props.explained ? PANEL_COPY.actions.hideExplanation : PANEL_COPY.actions.explain}
            </Button>
          )}
          {obligation.awaitingDecision && mayDecide && (
            <Button appearance="primary" spacing="compact" onClick={props.onDecide}>
              {PANEL_COPY.actions.decide}
            </Button>
          )}
          {obligation.decision !== null && mayDecide && (
            <Button appearance="subtle" spacing="compact" onClick={props.onChangeDecision}>
              {PANEL_COPY.actions.changeDecision}
            </Button>
          )}
          {obligation.actions?.recordSubmission === true && (
            <Button spacing="compact" onClick={props.onRecordSubmission}>
              {PANEL_COPY.actions.recordSubmission}
            </Button>
          )}
          {can.pauseExtend && confirmedDeadline && (
            <Button appearance="subtle" spacing="compact" onClick={props.onExtend}>
              {PANEL_COPY.actions.extend}
            </Button>
          )}
          {can.pauseExtend && obligation.pausable && confirmedDeadline && state !== 'paused' && (
            <Button appearance="subtle" spacing="compact" onClick={props.onPause}>
              {PANEL_COPY.actions.pause}
            </Button>
          )}
          {can.pauseExtend &&
            state === 'paused' &&
            obligation.adjustments.activePause?.statement === 'oral' && (
              <Button appearance="subtle" spacing="compact" onClick={props.onPause}>
                {PANEL_COPY.actions.writtenStatement}
              </Button>
            )}
          {can.pauseExtend && state === 'paused' && (
            <Button appearance="subtle" spacing="compact" onClick={props.onResume}>
              {PANEL_COPY.actions.resume}
            </Button>
          )}
        </Inline>

        {props.explained && (
          <Box xcss={styles.explanation}>
            <ClockExplanation
              lines={explainObligation(obligation, { zone, nameOf: (id) => nameOf(board, id) })}
            />
          </Box>
        )}
      </Stack>
    </Card>
  );
}
