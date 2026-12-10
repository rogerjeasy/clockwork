import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import Link from '@atlaskit/link';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { token } from '@atlaskit/tokens';
import type { DraftsView, Role } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import { StatusIcon, usePlatformContext } from '@clockwork/ui-shared';
import { useState, type ComponentProps, type ReactNode } from 'react';
import { DRAFTS_COPY } from '../../copy';
import { ApprovalSection } from './ApprovalSection';
import { DraftFieldRow } from './DraftFieldRow';
import { keptByRefill, requiredMissing } from './format';

const C = DRAFTS_COPY.form;

const styles = cssMap({
  // The list lays itself out: a wrapper between <ul> and <li> breaks list semantics.
  list: {
    display: 'flex',
    flexDirection: 'column',
    paddingInlineStart: token('space.0'),
    marginBlock: token('space.0'),
    listStyle: 'none',
  },
  text: { minWidth: '0', overflowWrap: 'anywhere' },
});

type Selected = NonNullable<DraftsView['selected']>;

/** A notice's form: where it comes from, what is still to do, then its fields (DESIGN.md S5). */
export function DraftForm(props: {
  readonly view: DraftsView;
  readonly selected: Selected;
  readonly onEdit: (fieldId: string) => void;
  readonly onCompare: () => void;
  readonly onRefill: () => Promise<void>;
  readonly onMask: (fieldId: string) => void;
  readonly proposals: ComponentProps<typeof DraftFieldRow>['proposals'];
  /** Opens the review of the latest version for approval (F6 A7). */
  readonly onReview: () => void;
  /** Reviews the demo's own text to approve it with four-eyes waived (ADR-52). */
  readonly onReviewWaived: () => void;
  /** Asks for approval of the latest version (F6.2 R2). */
  readonly onRequest: () => Promise<void>;
  /** Opens the withdrawal of the viewer's approval in a role (F6.2 R1). */
  readonly onWithdraw: (role: Role) => void;
  /** True once the notice is recorded as filed. */
  readonly filed: boolean;
  /** Export and filing (F5.2), shown once a version is saved. */
  readonly filing?: (missingRequired: number) => ReactNode;
}) {
  const { selected } = props;
  const { timezone } = usePlatformContext();
  const [showOptional, setShowOptional] = useState(false);
  const [confirmRefill, setConfirmRefill] = useState(false);
  const [refilling, setRefilling] = useState(false);
  const missing = requiredMissing(selected);
  const kept = keptByRefill(selected);
  const changed = selected.fields.filter((f) => f.changedSince !== null).length;
  const flagged = selected.fields.filter((f) => f.findings.length > 0).length;
  const proposed = selected.fields.filter((f) => f.proposal).length;
  const fillable = selected.fields.filter(
    (f) => f.origin === 'filled' || f.origin === 'missing',
  ).length;
  // An empty optional field folds away, unless proposed words wait on it (F5.3).
  const optional = selected.fields.filter(
    (f) => f.required === 'optional' && f.value === null && !f.proposal,
  );
  const shown = selected.fields.filter((f) => showOptional || !optional.includes(f));
  const name = (accountId: string) =>
    props.view.people.find((p) => p.accountId === accountId)?.displayName ?? accountId;
  const { version } = selected;

  return (
    <Box as="section" aria-label={C.region}>
      <Stack space="space.150">
        <Stack space="space.050">
          <Box xcss={styles.text}>
            <Text as="p" size="small" color="color.text.subtle">
              {C.template(selected.template.report.label)} ·{' '}
              {selected.template.citation.url ? (
                <Link href={selected.template.citation.url} target="_blank">
                  {selected.template.citation.ref}
                </Link>
              ) : (
                selected.template.citation.ref
              )}
            </Text>
          </Box>
          <Text as="p" size="small">
            {version
              ? C.saved(
                  version.number,
                  name(version.savedBy),
                  formatDual(version.savedAt, timezone),
                )
              : C.notSaved}
          </Text>
        </Stack>
        <Stack space="space.075">
          <Inline space="space.075" alignBlock="start">
            <StatusIcon ok={missing === 0} label="" />
            <Text as="p" size="small">
              {missing === 0 ? C.complete : C.missingRequired(missing)}
            </Text>
          </Inline>
          {proposed > 0 && (
            <Text as="p" size="small" weight="medium">
              {C.proposed(proposed)}
            </Text>
          )}
          {flagged > 0 && (
            <Inline space="space.075" alignBlock="start">
              <StatusIcon ok={false} label="" />
              <Text as="p" size="small">
                {C.findings(flagged)}
              </Text>
            </Inline>
          )}
          {changed > 0 && (
            <Inline space="space.075" alignBlock="start">
              <StatusIcon ok={false} label="" />
              <Text as="p" size="small">
                {C.changed(changed)}
              </Text>
            </Inline>
          )}
        </Stack>
        <ApprovalSection
          view={props.view}
          selected={selected}
          onReview={props.onReview}
          onReviewWaived={props.onReviewWaived}
          onRequest={props.onRequest}
          onWithdraw={props.onWithdraw}
          filed={props.filed}
        />
        {version !== null && props.filing?.(missing)}
        <Inline space="space.100" shouldWrap>
          {fillable > 0 && version !== null && (
            <Button
              onClick={() => {
                setConfirmRefill(true);
              }}
            >
              {C.refill}
            </Button>
          )}
          {selected.versions.length > 1 && <Button onClick={props.onCompare}>{C.compare}</Button>}
        </Inline>
        {confirmRefill && (
          <Stack space="space.100">
            <Text as="p" size="small">
              {C.refillExplain(fillable)}
            </Text>
            {kept.length > 0 && (
              <Text as="p" size="small">
                {kept.length > 5
                  ? C.refillKeepsMore(
                      kept
                        .slice(0, 5)
                        .map((f) => f.id)
                        .join(', '),
                      kept.length - 5,
                    )
                  : C.refillKeeps(kept.map((f) => f.id).join(', '))}
              </Text>
            )}
            <Inline space="space.100" shouldWrap>
              <Button
                appearance="primary"
                isLoading={refilling}
                onClick={() => {
                  setRefilling(true);
                  void props.onRefill().finally(() => {
                    setRefilling(false);
                    setConfirmRefill(false);
                  });
                }}
              >
                {C.refillConfirm}
              </Button>
              <Button
                appearance="subtle"
                onClick={() => {
                  setConfirmRefill(false);
                }}
              >
                {C.cancel}
              </Button>
            </Inline>
          </Stack>
        )}
        <Box as="ul" xcss={styles.list}>
          {shown.map((field) => (
            <DraftFieldRow
              key={field.id}
              field={field}
              onEdit={props.onEdit}
              onMask={props.onMask}
              proposals={props.proposals}
            />
          ))}
        </Box>
        {optional.length > 0 && (
          <Box>
            <Button
              appearance="subtle"
              aria-expanded={showOptional}
              onClick={() => {
                setShowOptional(!showOptional);
              }}
            >
              {showOptional ? C.hideOptional : C.showOptional(optional.length)}
            </Button>
          </Box>
        )}
      </Stack>
    </Box>
  );
}
