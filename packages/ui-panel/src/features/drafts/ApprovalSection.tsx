import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { ROLE_LABELS, type ApprovalView, type DraftsView, type Role } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import { StatusIcon, usePlatformContext } from '@clockwork/ui-shared';
import { useState } from 'react';
import { DRAFTS_COPY } from '../../copy';

const A = DRAFTS_COPY.approval;

const styles = cssMap({ text: { minWidth: '0', overflowWrap: 'anywhere' } });

type Selected = NonNullable<DraftsView['selected']>;

/** A line beside its decorative icon: the text says the same, so the icon has no label. */
function Line(props: { readonly ok: boolean; readonly children: string }) {
  return (
    <Inline space="space.075" alignBlock="start">
      <StatusIcon ok={props.ok} label="" />
      <Box xcss={styles.text}>
        <Text as="p" size="small">
          {props.children}
        </Text>
      </Box>
    </Inline>
  );
}

/** Why the caller cannot approve now, in words; null when they can or nothing is left. */
function blockedText(approval: ApprovalView, latest: number | null): string | null {
  switch (approval.blocked) {
    case null:
    case 'done':
    case 'not_required':
      return null;
    case 'no_role': {
      const open = approval.required.filter(
        (role) => !approval.approvals.some((a) => a.role === role && a.version === latest),
      );
      return A.blocked.no_role(open.map((role) => ROLE_LABELS[role]).join(', '));
    }
    default:
      return A.blocked[approval.blocked];
  }
}

/**
 * Who must approve the notice and who has (F6 A8): each required role against
 * the latest version, an earlier version's approval a newer save replaced
 * (A1), and Review and approve when the caller may.
 */
export function ApprovalSection(props: {
  readonly view: DraftsView;
  readonly selected: Selected;
  readonly onReview: () => void;
  /** Reviews the demo's own text to approve it with four-eyes waived (ADR-52). */
  readonly onReviewWaived: () => void;
  /** Asks who could approve the latest version (F6.2 R2). */
  readonly onRequest: () => Promise<void>;
  /** Takes back the viewer's own approval in a role (F6.2 R1). */
  readonly onWithdraw: (role: Role) => void;
  /** True once the notice is recorded as filed: its approvals are then final. */
  readonly filed: boolean;
}) {
  const { timezone, accountId } = usePlatformContext();
  const [asking, setAsking] = useState(false);
  const { approval } = props.selected;
  if (!approval) return null;
  const name = (accountId: string) =>
    props.view.people.find((p) => p.accountId === accountId)?.displayName ?? accountId;
  const latest = props.selected.version?.number ?? null;
  const blocked = blockedText(approval, latest);
  // Offered only when nobody else's approval is possible for the caller (ADR-52).
  const waivable = approval.canApproveAs.length === 0 && (approval.demoWaiver ?? []).length > 0;
  // Only a request for the version shown still matters to the reader.
  const requested = approval.requested?.version === latest ? approval.requested : null;
  return (
    <Box as="section" aria-label={A.region}>
      <Stack space="space.075">
        <Text as="p" size="small" weight="medium">
          {A.region}
        </Text>
        {approval.blocked === 'not_required' && <Line ok>{A.notRequired}</Line>}
        {approval.required.map((role) => {
          const label = ROLE_LABELS[role];
          const given = approval.approvals.find((a) => a.role === role && a.version === latest);
          if (given) {
            return (
              <Stack key={role} space="space.050">
                <Line ok>
                  {`${A.approved(label, name(given.by), formatDual(given.at, timezone))}${
                    given.fourEyesWaived ? A.waivedSuffix : ''
                  }`}
                </Line>
                {given.by === accountId && !props.filed && (
                  <Box>
                    <Button
                      appearance="subtle"
                      spacing="compact"
                      aria-label={A.withdrawRole(label)}
                      onClick={() => {
                        props.onWithdraw(role);
                      }}
                    >
                      {A.withdraw}
                    </Button>
                  </Box>
                )}
              </Stack>
            );
          }
          const earlier = approval.approvals.findLast((a) => a.role === role);
          return (
            <Stack key={role} space="space.050">
              {earlier && latest !== null && (
                <Line ok={false}>
                  {A.earlier(name(earlier.by), label, earlier.version, latest)}
                </Line>
              )}
              <Line ok={false}>
                {latest === null ? A.awaitingUnsaved(label) : A.awaiting(label, latest)}
              </Line>
            </Stack>
          );
        })}
        {(approval.withdrawals ?? []).map((w) => (
          <Box key={`${w.version}-${w.role}-${w.at}`} xcss={styles.text}>
            <Text as="p" size="small" color="color.text.subtle">
              {A.withdrawn(
                name(w.by),
                w.version,
                ROLE_LABELS[w.role],
                formatDual(w.at, timezone),
                w.reason,
              )}
            </Text>
          </Box>
        ))}
        {requested && (
          <Box xcss={styles.text}>
            <Text as="p" size="small" color="color.text.subtle">
              {requested.notified === false
                ? A.requestUnposted(name(requested.by), formatDual(requested.at, timezone))
                : A.requested(
                    name(requested.by),
                    formatDual(requested.at, timezone),
                    requested.mentioned.map(name).join(', '),
                  )}
            </Text>
          </Box>
        )}
        {blocked !== null && (
          <Box xcss={styles.text}>
            <Text as="p" size="small" color="color.text.subtle">
              {blocked}
            </Text>
          </Box>
        )}
        {waivable && (
          <Box xcss={styles.text}>
            <Text as="p" size="small">
              {A.demoWaiver}
            </Text>
          </Box>
        )}
        {(approval.canApproveAs.length > 0 || waivable || approval.canRequest === true) && (
          <Inline space="space.100" shouldWrap>
            {approval.canApproveAs.length > 0 && (
              <Button appearance="primary" onClick={props.onReview}>
                {A.review}
              </Button>
            )}
            {waivable && <Button onClick={props.onReviewWaived}>{A.approveWaived}</Button>}
            {approval.canRequest === true && (
              <Button
                isLoading={asking}
                onClick={() => {
                  setAsking(true);
                  void props.onRequest().finally(() => {
                    setAsking(false);
                  });
                }}
              >
                {A.request}
              </Button>
            )}
          </Inline>
        )}
      </Stack>
    </Box>
  );
}
