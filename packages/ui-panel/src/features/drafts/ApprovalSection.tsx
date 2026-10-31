import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { ROLE_LABELS, type ApprovalView, type DraftsView } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import { StatusIcon, usePlatformContext } from '@clockwork/ui-shared';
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
}) {
  const { timezone } = usePlatformContext();
  const { approval } = props.selected;
  if (!approval) return null;
  const name = (accountId: string) =>
    props.view.people.find((p) => p.accountId === accountId)?.displayName ?? accountId;
  const latest = props.selected.version?.number ?? null;
  const blocked = blockedText(approval, latest);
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
              <Line key={role} ok>
                {A.approved(label, name(given.by), formatDual(given.at, timezone))}
              </Line>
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
        {blocked !== null && (
          <Box xcss={styles.text}>
            <Text as="p" size="small" color="color.text.subtle">
              {blocked}
            </Text>
          </Box>
        )}
        {approval.canApproveAs.length > 0 && (
          <Box>
            <Button appearance="primary" onClick={props.onReview}>
              {A.review}
            </Button>
          </Box>
        )}
      </Stack>
    </Box>
  );
}
