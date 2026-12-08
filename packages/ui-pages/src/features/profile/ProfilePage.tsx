import Button from '@atlaskit/button/new';
import Heading from '@atlaskit/heading';
import { Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import SectionMessage from '@atlaskit/section-message';
import type { EntityReadinessView, ProfileView } from '@clockwork/shared';
import type { EntityProfile } from '@clockwork/shared/rules';
import { formatDual } from '@clockwork/shared/time';
import {
  EmptyState,
  LoadingSkeleton,
  PageShell,
  QueryBoundary,
  useLiveView,
  usePlatformContext,
} from '@clockwork/ui-shared';
import { Fragment, lazy, Suspense, useState } from 'react';
import { SETTINGS_COPY } from '../../copy';
import { EntityCard } from './EntityCard';
import { draftOf, type EntityDraft } from './model';

// Editing loads only when someone edits: most visitors only read the profile.
const EntityForm = lazy(() => import('./EntityForm').then((m) => ({ default: m.EntityForm })));
const RenameForm = lazy(() => import('./EntityForm').then((m) => ({ default: m.RenameForm })));
const ReviewPanel = lazy(() => import('./ReviewPanel').then((m) => ({ default: m.ReviewPanel })));
const HistoryPanel = lazy(() =>
  import('./HistoryPanel').then((m) => ({ default: m.HistoryPanel })),
);

const C = SETTINGS_COPY.profile;

/** What the page is doing: reading, editing one entity, renaming, or reviewing an edit. */
type Mode =
  | { readonly kind: 'read' }
  | {
      readonly kind: 'entity';
      /** Null for an entity being added. */
      readonly entityId: string | null;
      readonly draft: EntityDraft;
      /** A first profile's name, asked with its first entity. */
      readonly groupName: string;
      /** The readiness the last review gave, which names regulators still to add. */
      readonly reviewed: readonly EntityReadinessView[];
    }
  | { readonly kind: 'rename'; readonly name: string }
  | {
      readonly kind: 'review';
      readonly next: EntityProfile;
      /** Where "Back to editing" returns. */
      readonly back: Exclude<Mode, { kind: 'review' } | { kind: 'read' }>;
    };

/** Apps › Clockwork › Entity profile (F1.1, DESIGN.md S10): read by all, edited by a few. */
export function ProfilePage() {
  const live = useLiveView('v2.profile.get', {}, 0);
  return (
    <PageShell title={C.title} density="comfortable">
      <QueryBoundary query={live.query} loading={<LoadingSkeleton lines={4} />}>
        {() =>
          live.view && (
            <Profile
              view={live.view}
              notice={live.notice}
              onSaved={(view) => {
                live.replace(view, C.saved);
              }}
              onDismiss={live.dismissNotice}
            />
          )
        }
      </QueryBoundary>
    </PageShell>
  );
}

function Profile(props: {
  readonly view: ProfileView;
  readonly notice: string | null;
  readonly onSaved: (view: ProfileView) => void;
  readonly onDismiss: () => void;
}) {
  const { view } = props;
  const { timezone } = usePlatformContext();
  const [mode, setMode] = useState<Mode>({ kind: 'read' });
  const [history, setHistory] = useState(false);
  const profile = view.profile;
  const reading = mode.kind === 'read';
  const editEntity = (entityId: string | null) => {
    props.onDismiss();
    const entity = profile?.entities.find((e) => e.id === entityId) ?? null;
    setMode({
      kind: 'entity',
      entityId,
      draft: draftOf(entity, timezone),
      groupName: '',
      reviewed: [],
    });
  };
  const who =
    view.people.find((person) => person.accountId === view.changed?.by)?.displayName ?? C.someone;

  if (mode.kind === 'review') {
    return (
      <Suspense fallback={<LoadingSkeleton lines={4} />}>
        <ReviewPanel
          view={view}
          next={mode.next}
          onBack={(reviewed) => {
            setMode(mode.back.kind === 'entity' ? { ...mode.back, reviewed } : mode.back);
          }}
          onSaved={(saved) => {
            setMode({ kind: 'read' });
            props.onSaved(saved);
          }}
        />
      </Suspense>
    );
  }

  const form = (entityId: string | null) =>
    mode.kind === 'entity' && mode.entityId === entityId ? (
      <Suspense fallback={<LoadingSkeleton lines={4} />}>
        <EntityForm
          view={view}
          entityId={mode.entityId}
          draft={mode.draft}
          groupName={mode.groupName}
          reviewed={mode.reviewed}
          onChange={(draft) => {
            setMode({ ...mode, draft });
          }}
          onGroupName={(groupName) => {
            setMode({ ...mode, groupName });
          }}
          onCancel={() => {
            setMode({ kind: 'read' });
          }}
          onReview={(next) => {
            setMode({ kind: 'review', next, back: mode });
          }}
        />
      </Suspense>
    ) : null;

  return (
    <Stack space="space.200">
      <Text as="p">{C.intro}</Text>
      {!view.canEdit && (
        <Text as="p" color="color.text.subtle">
          {C.readOnly}
        </Text>
      )}
      {props.notice !== null && (
        <SectionMessage appearance="success">
          <Text as="p">{props.notice}</Text>
        </SectionMessage>
      )}
      {view.changed && (
        <Text as="p" size="small" color="color.text.subtle">
          {view.changed.by === null
            ? C.neverChanged
            : C.changed(who, formatDual(view.changed.at, timezone))}
        </Text>
      )}
      {profile === null && reading ? (
        view.canEdit ? (
          <Stack space="space.150">
            <EmptyState {...C.empty} />
            <Inline>
              <Button
                appearance="primary"
                onClick={() => {
                  editEntity(null);
                }}
              >
                {C.add}
              </Button>
            </Inline>
          </Stack>
        ) : (
          <EmptyState title={C.empty.title} description={C.noEntitiesReadOnly} />
        )
      ) : (
        <Stack space="space.200">
          {profile && (
            <Inline space="space.100" spread="space-between" alignBlock="center" shouldWrap>
              <Heading size="medium" as="h2">
                {profile.name}
              </Heading>
              {view.canEdit && reading && (
                <Inline space="space.100" shouldWrap>
                  <Button
                    onClick={() => {
                      props.onDismiss();
                      setMode({ kind: 'rename', name: profile.name });
                    }}
                  >
                    {C.rename}
                  </Button>
                  <Button
                    appearance="primary"
                    onClick={() => {
                      editEntity(null);
                    }}
                  >
                    {C.add}
                  </Button>
                </Inline>
              )}
            </Inline>
          )}
          {mode.kind === 'rename' && profile && (
            <Suspense fallback={<LoadingSkeleton lines={2} />}>
              <RenameForm
                name={mode.name}
                onChange={(name) => {
                  setMode({ kind: 'rename', name });
                }}
                onCancel={() => {
                  setMode({ kind: 'read' });
                }}
                onReview={(name) => {
                  setMode({ kind: 'review', next: { ...profile, name }, back: mode });
                }}
              />
            </Suspense>
          )}
          {form(null)}
          {profile?.entities.map((entity) =>
            mode.kind === 'entity' && mode.entityId === entity.id ? (
              <Fragment key={entity.id}>{form(entity.id)}</Fragment>
            ) : (
              <EntityCard
                key={entity.id}
                entity={entity}
                view={view}
                readiness={view.readiness.find((r) => r.entityId === entity.id)}
                onEdit={
                  view.canEdit && reading
                    ? () => {
                        editEntity(entity.id);
                      }
                    : null
                }
              />
            ),
          )}
        </Stack>
      )}
      {profile && (
        <Inline>
          <Button
            appearance="subtle"
            aria-expanded={history}
            onClick={() => {
              setHistory(!history);
            }}
          >
            {history ? C.hideHistory : C.history}
          </Button>
        </Inline>
      )}
      {history && (
        <Suspense fallback={<LoadingSkeleton lines={3} />}>
          {/* Keyed by the version shown, so a save reloads the history. */}
          <HistoryPanel key={view.changed?.version ?? 0} />
        </Suspense>
      )}
    </Stack>
  );
}
