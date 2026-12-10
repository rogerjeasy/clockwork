import Button from '@atlaskit/button/new';
import { Checkbox } from '@atlaskit/checkbox';
import { cssMap } from '@atlaskit/css';
import { CharacterCounter, Fieldset, Label } from '@atlaskit/form';
import Heading from '@atlaskit/heading';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { RadioGroup } from '@atlaskit/radio';
import TextArea from '@atlaskit/textarea';
import { token } from '@atlaskit/tokens';
import { ROLE_LABELS, type DraftsView, type Role } from '@clockwork/shared';
import { formatDual } from '@clockwork/shared/time';
import { StatusIcon, useMutation, usePlatformContext } from '@clockwork/ui-shared';
import { ConfirmLegalAction, DialogFrame } from '@clockwork/ui-shared/legal';
import { useState } from 'react';
import { DRAFTS_COPY, PANEL_COPY } from '../../copy';
import { Changes } from './DraftCompareDialog';
import { fieldName, formatDraftValue, originText, requiredMissing } from './format';

const A = DRAFTS_COPY.approve;
const FORM = DRAFTS_COPY.form;
const COMMENT_MAX = 1000;

const styles = cssMap({
  list: {
    display: 'flex',
    flexDirection: 'column',
    paddingInlineStart: token('space.0'),
    marginBlock: token('space.0'),
    listStyle: 'none',
  },
  field: {
    paddingBlock: token('space.075'),
    borderBlockEndWidth: token('border.width'),
    borderBlockEndStyle: 'solid',
    borderBlockEndColor: token('color.border'),
    minWidth: '0',
  },
  text: { minWidth: '0', overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' },
});

type Selected = NonNullable<DraftsView['selected']>;

function Check(props: { readonly ok: boolean; readonly children: string }) {
  return (
    <Box as="li">
      <Inline space="space.075" alignBlock="start">
        <StatusIcon ok={props.ok} label="" />
        <Box xcss={styles.text}>
          <Text as="p" size="small">
            {props.children}
          </Text>
        </Box>
      </Inline>
    </Box>
  );
}

/** What the approver checks before approving (DESIGN.md S6): completeness, flags, changed facts. */
function Checklist(props: { readonly view: DraftsView; readonly selected: Selected }) {
  const { selected } = props;
  const missing = requiredMissing(selected);
  const flagged = selected.fields.filter((f) => f.findings.length > 0).length;
  const changed = selected.fields.filter((f) => f.changedSince !== null).length;
  const latest = selected.version?.number;
  const given = (selected.approval?.approvals ?? []).filter((a) => a.version === latest);
  const name = (id: string) => props.view.people.find((p) => p.accountId === id)?.displayName ?? id;
  return (
    <Stack space="space.075">
      <Heading size="xxsmall" as="h3">
        {A.checklist}
      </Heading>
      <Box as="ul" xcss={styles.list}>
        <Check ok={missing === 0}>
          {missing === 0 ? FORM.complete : FORM.missingRequired(missing)}
        </Check>
        {flagged > 0 && <Check ok={false}>{FORM.findings(flagged)}</Check>}
        {changed > 0 && <Check ok={false}>{FORM.changed(changed)}</Check>}
        {given.length > 0 && (
          <Check ok>
            {A.approvedSoFar(given.map((a) => `${name(a.by)} (${ROLE_LABELS[a.role]})`).join(', '))}
          </Check>
        )}
      </Box>
    </Stack>
  );
}

/** Every field of the version, read-only, with where its value came from. */
function Fields({ selected }: { readonly selected: Selected }) {
  const { timezone, locale } = usePlatformContext();
  const shown = selected.fields.filter((f) => f.required !== 'optional' || f.value !== null);
  return (
    <Stack space="space.075">
      <Heading size="xxsmall" as="h3">
        {A.fields}
      </Heading>
      <Box as="ul" xcss={styles.list} aria-label={A.fields}>
        {shown.map((field) => (
          <Box as="li" key={field.id} xcss={styles.field}>
            <Stack space="space.025">
              <Box xcss={styles.text}>
                <Text as="span" weight="medium">
                  {fieldName(field)}
                </Text>
              </Box>
              <Box xcss={styles.text}>
                <Text as="p">{formatDraftValue(field, field.value, timezone, locale)}</Text>
              </Box>
              <Text as="p" size="small" color="color.text.subtle">
                {originText(field)}
              </Text>
            </Stack>
          </Box>
        ))}
      </Box>
    </Stack>
  );
}

/**
 * Reviews the latest saved version of a notice and approves it in one role
 * (DESIGN.md S6, F6 A7): the checklist, what changed since the version last
 * approved (else the one before), every field with its source, then the
 * attestation. The approval binds to the version and hash shown.
 */
export default function DraftApproveDialog(props: {
  readonly view: DraftsView;
  readonly onClose: () => void;
  readonly onDone: (drafts: DraftsView, notice: string) => void;
  /** Approve the demo's own text with four-eyes waived (ADR-52). */
  readonly waiveFourEyes?: boolean;
}) {
  const { timezone } = usePlatformContext();
  const { selected } = props.view;
  const approval = selected?.approval;
  const waive = props.waiveFourEyes === true;
  const roles = (waive ? approval?.demoWaiver : approval?.canApproveAs) ?? [];
  const [role, setRole] = useState<Role | null>(roles[0] ?? null);
  const [attested, setAttested] = useState(false);
  const [comment, setComment] = useState('');
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const { run } = useMutation('v1.drafts.approve');
  const version = selected?.version;
  if (!selected || !version || !approval || role === null) {
    // A modal opened from a view that has since changed: say so instead of an empty frame.
    return (
      <DialogFrame
        title={A.title}
        onClose={props.onClose}
        footer={
          <Inline alignInline="end">
            <Button appearance="primary" onClick={props.onClose}>
              {A.close}
            </Button>
          </Inline>
        }
      >
        <Text as="p">{A.nothing}</Text>
      </DialogFrame>
    );
  }
  const name = (id: string) => props.view.people.find((p) => p.accountId === id)?.displayName ?? id;
  const title = props.view.obligations.find((o) => o.key === selected.obligationKey)?.title;
  const label = ROLE_LABELS[role];
  // Compare with the version last approved, else the one before it.
  const approvedEarlier = approval.approvals.findLast((a) => a.version < version.number);
  const from = approvedEarlier?.version ?? (version.number > 1 ? version.number - 1 : null);
  const trimmed = comment.trim();
  const shortHash = `${version.contentHash.slice(0, 12)}…`;
  return (
    <ConfirmLegalAction
      title={A.title}
      confirmLabel={A.confirm(label)}
      canConfirm={attested && trimmed.length <= COMMENT_MAX}
      onClose={props.onClose}
      onConfirm={async () => {
        const envelope = await run({
          obligationKey: selected.obligationKey,
          version: version.number,
          contentHash: version.contentHash,
          role,
          attested: true,
          comment: trimmed === '' ? null : trimmed,
          ...(waive && { waiveFourEyes: true as const }),
          idempotencyKey,
        });
        if (!envelope.ok) return envelope.error;
        props.onDone(
          envelope.data,
          waive ? A.doneWaived(version.number, label) : A.done(version.number, label),
        );
        return null;
      }}
      record={[
        ...(title ? [{ label: A.notice, value: title }] : []),
        { label: A.version, value: DRAFTS_COPY.notice.version(version.number) },
        { label: A.contentHash, value: shortHash },
        { label: A.role, value: label },
        ...(waive ? [{ label: A.fourEyes, value: A.fourEyesWaived }] : []),
        { label: A.by, value: PANEL_COPY.dialog.you },
        { label: A.at, value: PANEL_COPY.dialog.whenConfirmed },
      ]}
    >
      <Stack space="space.200">
        {waive && (
          <Box xcss={styles.text}>
            <Text as="p">{A.waivedNote}</Text>
          </Box>
        )}
        <Stack space="space.050">
          <Text as="p" size="small">
            {A.saved(version.number, name(version.savedBy), formatDual(version.savedAt, timezone))}
          </Text>
          <Box xcss={styles.text}>
            <Text as="p" size="small" color="color.text.subtle">
              {A.hash(shortHash)}
            </Text>
          </Box>
        </Stack>
        <Checklist view={props.view} selected={selected} />
        <Stack space="space.075">
          {from === null ? (
            <Text as="p" size="small">
              {A.firstVersion}
            </Text>
          ) : (
            <>
              <Heading size="xxsmall" as="h3">
                {approvedEarlier
                  ? A.changesSinceApproved(from, name(approvedEarlier.by))
                  : A.changesSince(from)}
              </Heading>
              <Changes selected={selected} from={from} to={version.number} />
            </>
          )}
        </Stack>
        <Fields selected={selected} />
        {roles.length > 1 && (
          <Fieldset legend={A.as}>
            <RadioGroup
              name="cw-approve-role"
              value={role}
              options={roles.map((value) => ({ label: ROLE_LABELS[value], value }))}
              onChange={(event) => {
                setRole(event.currentTarget.value as Role);
              }}
            />
          </Fieldset>
        )}
        <Checkbox
          name="cw-approve-attest"
          label={A.attest}
          isChecked={attested}
          onChange={(event) => {
            setAttested(event.currentTarget.checked);
          }}
        />
        <Stack space="space.050">
          <Label htmlFor="cw-approve-comment">{A.comment}</Label>
          <TextArea
            id="cw-approve-comment"
            value={comment}
            onChange={(event) => {
              setComment(event.currentTarget.value);
            }}
          />
          <CharacterCounter
            currentValue={comment}
            maxCharacters={COMMENT_MAX}
            inputId="cw-approve-comment"
          />
        </Stack>
      </Stack>
    </ConfirmLegalAction>
  );
}
