import Button from '@atlaskit/button/new';
import { cssMap } from '@atlaskit/css';
import { ErrorMessage, HelperMessage, Label } from '@atlaskit/form';
import Heading from '@atlaskit/heading';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import SectionMessage from '@atlaskit/section-message';
import TextArea from '@atlaskit/textarea';
import { token } from '@atlaskit/tokens';
import type {
  EntityReadinessView,
  ObligationEffectView,
  OutputOf,
  ProfileChangeView,
  ProfileView,
} from '@clockwork/shared';
import type { EntityProfile } from '@clockwork/shared/rules';
import { formatDual } from '@clockwork/shared/time';
import {
  Card,
  DataTable,
  EmptyState,
  QueryBoundary,
  useMutation,
  usePlatformContext,
  useQuery,
  type DataColumn,
} from '@clockwork/ui-shared';
import { useState } from 'react';
import { SETTINGS_COPY } from '../../copy';
import { regimeNames } from './model';

const C = SETTINGS_COPY.profile.review;
const FIELDS = SETTINGS_COPY.profile.fields;
const REASON_MAX = 2000;

const styles = cssMap({
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: token('space.050'),
    paddingInlineStart: token('space.200'),
    marginBlock: token('space.0'),
  },
  text: { minWidth: '0', overflowWrap: 'anywhere' },
});

type Review = OutputOf<'v2.profile.review'>;

/** The text of one change, as the review and the history list it. */
export function changeText(change: ProfileChangeView): string {
  switch (change.kind) {
    case 'profile_named':
      return C.named(change.name);
    case 'entity_added':
      return C.added(change.name);
    case 'entity_removed':
      return C.removed(change.name);
    case 'entity_changed':
      return C.changedFields(change.name, change.fields.map((field) => FIELDS[field]).join(', '));
    case 'closures_changed':
      return C.closures;
  }
}

/**
 * What an edit changes, before it is saved (F1.1 P7): in the profile, and in
 * the obligations of the incidents the editor can open. A change that removes
 * an obligation with a record needs a reason.
 */
export function ReviewPanel(props: {
  readonly view: ProfileView;
  readonly next: EntityProfile;
  readonly onBack: (reviewed: readonly EntityReadinessView[]) => void;
  readonly onSaved: (view: ProfileView) => void;
}) {
  const expectedVersion = props.view.changed?.version ?? 0;
  const query = useQuery('v2.profile.review', { profile: props.next, expectedVersion });
  return (
    <Card label={C.title}>
      <Stack space="space.200">
        <Heading size="small" as="h3">
          {C.title}
        </Heading>
        <QueryBoundary query={query}>
          {(review) => <Reviewed {...props} review={review} expectedVersion={expectedVersion} />}
        </QueryBoundary>
        {query.status !== 'success' && (
          <Inline>
            <Button
              appearance="subtle"
              onClick={() => {
                props.onBack([]);
              }}
            >
              {C.back}
            </Button>
          </Inline>
        )}
      </Stack>
    </Card>
  );
}

function Reviewed(props: {
  readonly view: ProfileView;
  readonly next: EntityProfile;
  readonly review: Review;
  readonly expectedVersion: number;
  readonly onBack: (reviewed: readonly EntityReadinessView[]) => void;
  readonly onSaved: (view: ProfileView) => void;
}) {
  const { review, view } = props;
  const { timezone } = usePlatformContext();
  const save = useMutation('v2.profile.save');
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  // The save reviews again; if an incident changed since, it can ask for a reason this review did not.
  const [asked, setAsked] = useState(false);
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const why = reason.trim();
  const needsReason = review.reasonRequired || asked;
  const reasonMissing = needsReason && (why === '' || why.length > REASON_MAX);
  const missing = review.readiness.flatMap((r) =>
    r.missing.map((key) => {
      const slot = r.regulators.find((s) => s.key === key);
      return regimeNames(view, slot?.regimeIds ?? [key]);
    }),
  );
  const columns: readonly DataColumn<ObligationEffectView>[] = [
    {
      key: 'incident',
      width: 30,
      label: C.columns.incident,
      render: (effect) => (
        <Box xcss={styles.text}>
          <Stack space="space.025">
            <Text as="span" weight="medium">
              {effect.issueKey}
            </Text>
            <Text as="span" size="small" color="color.text.subtle">
              {effect.summary}
            </Text>
          </Stack>
        </Box>
      ),
    },
    { key: 'obligation', width: 35, label: C.columns.obligation, render: (e) => e.title },
    {
      key: 'effect',
      width: 35,
      label: C.columns.effect,
      render: (effect) =>
        effect.kind === 'added'
          ? C.effect.added
          : effect.kind === 'removed'
            ? effect.recorded
              ? C.effect.removedRecorded
              : C.effect.removed
            : C.effect.moved(
                effect.from === null ? '—' : formatDual(effect.from, timezone),
                effect.to === null ? '—' : formatDual(effect.to, timezone),
              ),
    },
  ];
  return (
    <Stack space="space.200">
      <Stack space="space.075">
        <Heading size="xsmall" as="h4">
          {C.changes}
        </Heading>
        {review.changes.length === 0 ? (
          <Text as="p">{C.noChanges}</Text>
        ) : (
          <Box as="ul" xcss={styles.list}>
            {review.changes.map((change) => (
              <Box as="li" key={changeText(change)} xcss={styles.text}>
                <Text as="span">{changeText(change)}</Text>
              </Box>
            ))}
          </Box>
        )}
      </Stack>
      {missing.length > 0 && (
        <SectionMessage appearance="warning">
          <Text as="p">{C.missing(missing.join(', '))}</Text>
        </SectionMessage>
      )}
      <Stack space="space.075">
        <Heading size="xsmall" as="h4">
          {C.effects}
        </Heading>
        {view.profile === null ? (
          <Text as="p">{C.firstProfile}</Text>
        ) : (
          <DataTable
            label={C.effects}
            columns={columns}
            items={review.effects}
            itemKey={(e) => `${e.issueKey}|${e.obligationKey}`}
            cardLabel={(e) => `${e.issueKey}: ${e.title}`}
            empty={<EmptyState title={C.noEffects} description="" />}
            rowsPerPage={20}
          />
        )}
        {review.truncated && (
          <Text as="p" size="small">
            {C.truncated}
          </Text>
        )}
      </Stack>
      {needsReason && (
        <Stack space="space.050">
          <Label htmlFor="profile-reason">{C.reason}</Label>
          <TextArea
            id="profile-reason"
            value={reason}
            isInvalid={tried && reasonMissing}
            aria-describedby="profile-reason-help"
            onChange={(event) => {
              setReason(event.currentTarget.value);
            }}
          />
          <span id="profile-reason-help">
            {tried && reasonMissing ? (
              <ErrorMessage>{C.reasonHelp}</ErrorMessage>
            ) : (
              <HelperMessage>{C.reasonHelp}</HelperMessage>
            )}
          </span>
        </Stack>
      )}
      {save.error && (
        <SectionMessage appearance="error">
          <Text as="p">{save.error.message}</Text>
        </SectionMessage>
      )}
      <Inline space="space.100" shouldWrap>
        <Button
          appearance="primary"
          isLoading={save.pending}
          isDisabled={review.changes.length === 0}
          onClick={() => {
            setTried(true);
            if (reasonMissing) return;
            void save
              .run({
                profile: props.next,
                expectedVersion: props.expectedVersion,
                reason: needsReason ? why : null,
                idempotencyKey,
              })
              .then((envelope) => {
                if (envelope.ok) props.onSaved(envelope.data);
                else if (envelope.error.code === 'VALIDATION' && !needsReason) setAsked(true);
              });
          }}
        >
          {C.save}
        </Button>
        <Button
          appearance="subtle"
          onClick={() => {
            props.onBack(review.readiness);
          }}
        >
          {C.back}
        </Button>
      </Inline>
    </Stack>
  );
}
