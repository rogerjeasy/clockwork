import { cssMap } from '@atlaskit/css';
import Link from '@atlaskit/link';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { ROLE_LABELS, type WallView } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import {
  COPY,
  counterpartName,
  countdownText,
  DrillLozenge,
  obligationTitle,
  usePlatform,
  usePlatformContext,
} from '@clockwork/ui-shared';
import type { MouseEvent } from 'react';
import { PAGES_COPY } from '../copy';
import { awaitingApproval, incidentClock, type WallRow } from './wall/model';

const C = PAGES_COPY.row;

const styles = cssMap({
  // Long summaries, keys and names wrap instead of widening the page (docs/standards/ui.md).
  text: { minWidth: '0', overflowWrap: 'anywhere' },
  // Countdowns use tabular numerals so digits do not jump (DESIGN.md §7).
  countdown: { fontVariantNumeric: 'tabular-nums' },
});

/** An issue's key as a link to it in Jira. */
export function IssueLink({ issueKey }: { issueKey: string }) {
  const platform = usePlatform();
  const { siteUrl } = usePlatformContext();
  const path = `/browse/${issueKey}`;
  const open = (event: MouseEvent) => {
    // A plain click moves the Jira page (Custom UI runs in an iframe); a
    // modified click keeps the browser's own behaviour, such as a new tab.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)
      return;
    event.preventDefault();
    void platform.navigate(path);
  };
  return (
    <Link href={`${siteUrl ?? ''}${path}`} onClick={open}>
      {issueKey}
    </Link>
  );
}

/** The incident's key as a link to it, with its summary; a drill marked DRILL. */
export function IncidentCell({
  incident,
}: {
  incident: Pick<WallRow['incident'], 'issueKey' | 'summary' | 'drill'>;
}) {
  return (
    <Box xcss={styles.text}>
      <Stack space="space.025">
        <Inline space="space.075" alignBlock="center" shouldWrap>
          <Text as="span" weight="medium">
            <IssueLink issueKey={incident.issueKey} />
          </Text>
          {incident.drill && <DrillLozenge />}
        </Inline>
        <Text as="span" size="small" color="color.text.subtle">
          {incident.summary}
        </Text>
      </Stack>
    </Box>
  );
}

/** What is owed, to whom and by which entity; or which decisions an incident waits on. */
export function ObligationCell({ row, view }: { row: WallRow; view: WallView }) {
  if (row.kind === 'decision') {
    return (
      <Box xcss={styles.text}>
        <Stack space="space.025">
          <Text as="span" weight="medium">
            {C.decisionNeeded(row.regimes.join(', '))}
          </Text>
          {row.dueAt !== null && (
            <Text as="span" size="small" color="color.text.subtle">
              {C.ifNotifiable}
            </Text>
          )}
        </Stack>
      </Box>
    );
  }
  const { obligation } = row;
  const entity = view.entities.find((candidate) => candidate.id === obligation.entityId);
  const awaiting = awaitingApproval(obligation);
  return (
    <Box xcss={styles.text}>
      <Stack space="space.025">
        <Text as="span" weight="medium">
          {obligationTitle(obligation)}
        </Text>
        <Text as="span" size="small" color="color.text.subtle">
          {[counterpartName(obligation.counterpart), entity?.name].filter(Boolean).join(' · ')}
        </Text>
        {awaiting && (
          <Text as="span" size="small">
            {COPY.approval.awaiting(
              awaiting.roles.map((role) => ROLE_LABELS[role]).join(', '),
              awaiting.version,
            )}
          </Text>
        )}
      </Stack>
    </Box>
  );
}

/** The countdown, from the one shared timer; a drill's on its own virtual clock. */
export function TimeLeftCell({ row, now }: { row: WallRow; now: number }) {
  if (row.dueAt === null || row.timing === null) {
    return (
      <Text as="span" size="small" color="color.text.subtlest">
        {C.noClock}
      </Text>
    );
  }
  return (
    <Box xcss={styles.countdown}>
      <Text as="span" weight="medium">
        {countdownText({
          dueAt: row.dueAt,
          timing: row.timing,
          now: incidentClock(row.incident, now),
        })}
      </Text>
    </Box>
  );
}

/** The due instant in the user's zone with UTC (DESIGN.md §7). */
export function DueCell({ row }: { row: WallRow }) {
  const { timezone } = usePlatformContext();
  if (row.dueAt === null) return <Text as="span">{C.none}</Text>;
  return (
    <Box xcss={styles.text}>
      <Text as="span" size="small">
        <time dateTime={row.dueAt}>{formatDual(row.dueAt, timezone)}</time>
      </Text>
    </Box>
  );
}

/** Who acts: a named owner, else the owning role. */
export function ownerText(row: WallRow, view: WallView): string {
  if (row.kind === 'decision') return C.none;
  const { ownerAccount, ownerRole } = row.obligation;
  if (ownerAccount !== null) {
    const name = view.people.find((p) => p.accountId === ownerAccount)?.displayName;
    // Without names (degraded), the role, else that someone is named: never a raw account id.
    return name ?? (ownerRole === null ? C.namedOwner : PAGES_COPY.roles[ownerRole]);
  }
  return ownerRole === null ? C.none : PAGES_COPY.roles[ownerRole];
}
