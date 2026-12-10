import Button from '@atlaskit/button/new';
import { Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import {
  draftsModalResultSchema,
  type Board,
  type DraftsView,
  type PanelDialog,
  type ProposalView,
} from '@clockwork/shared';
import {
  EmptyState,
  LoadingSkeleton,
  QueryBoundary,
  useClient,
  useLiveView,
  usePlatform,
} from '@clockwork/ui-shared';
import { useState } from 'react';
import { DRAFTS_COPY } from '../../copy';
import { Notice } from '../board/Notice';
import { DraftForm } from './DraftForm';
import { FileNotice } from './FileNotice';
import { NoticePicker } from './NoticePicker';

const C = DRAFTS_COPY;

// A per-viewer convenience: the tab reopens on the notice being drafted.
// Storage can be missing or refused, so every access is guarded.
export const DRAFTS_OPEN_STORAGE_KEY = 'clockwork.drafts.open';

// Stored as `ISSUE|obligation key`: obligation keys repeat across incidents.
function rememberedNotice(issueKey: string): string | null {
  try {
    const stored = localStorage.getItem(DRAFTS_OPEN_STORAGE_KEY);
    return stored?.startsWith(`${issueKey}|`) ? stored.slice(issueKey.length + 1) : null;
  } catch {
    return null;
  }
}

function rememberNotice(issueKey: string, key: string | null) {
  try {
    if (key === null) localStorage.removeItem(DRAFTS_OPEN_STORAGE_KEY);
    else localStorage.setItem(DRAFTS_OPEN_STORAGE_KEY, `${issueKey}|${key}`);
  } catch {
    // Not stored; the tab opens on the list next time.
  }
}

export interface DraftsTabProps {
  readonly board: Board;
  /** Opens one of the board's dialogs, which hands the new board back to the panel. */
  readonly onDialog: (dialog: PanelDialog) => void;
  /** Changes with every poll and teammate signal the panel receives. */
  readonly liveVersion: number;
}

/** The Drafts tab (DESIGN.md S5): the incident's notices, then the one being drafted. */
export default function DraftsTab(props: DraftsTabProps) {
  const list = useLiveView('v1.drafts.get', { obligationKey: null }, props.liveVersion);
  const { issueKey } = props.board;
  const [open, setOpenState] = useState<string | null>(() => rememberedNotice(issueKey));
  const setOpen = (key: string | null) => {
    setOpenState(key);
    rememberNotice(issueKey, key);
  };
  return (
    <QueryBoundary query={list.query} loading={<LoadingSkeleton lines={4} />}>
      {(initial) => {
        const view = list.view ?? initial;
        if (view.obligations.length === 0) {
          return <EmptyState title={C.empty.title} description={C.empty.description} />;
        }
        const chosen = view.obligations.find((o) => o.key === open);
        if (!chosen) {
          return (
            <Stack space="space.150">
              <Text as="p" color="color.text.subtle">
                {C.choose}
              </Text>
              <NoticePicker view={view} onOpen={setOpen} />
            </Stack>
          );
        }
        return (
          // Keyed by the notice, so switching never shows the previous one's form.
          <OpenNotice
            key={chosen.key}
            obligationKey={chosen.key}
            title={chosen.entityName ? `${chosen.title} · ${chosen.entityName}` : chosen.title}
            board={props.board}
            liveVersion={props.liveVersion}
            onDialog={props.onDialog}
            onBack={() => {
              setOpen(null);
              void list.refresh();
            }}
          />
        );
      }}
    </QueryBoundary>
  );
}

function OpenNotice(props: {
  readonly obligationKey: string;
  readonly title: string;
  readonly board: Board;
  readonly liveVersion: number;
  readonly onDialog: (dialog: PanelDialog) => void;
  readonly onBack: () => void;
}) {
  const live = useLiveView(
    'v1.drafts.get',
    { obligationKey: props.obligationKey },
    props.liveVersion,
  );
  const platform = usePlatform();
  const client = useClient();
  /** Saves without edits (a refill or a mask) and shows the answer, or why it was refused. */
  const saveAndShow = async (
    view: DraftsView,
    change: { readonly refill?: boolean; readonly mask?: readonly string[] },
    notice: (version: number, before: number | null) => string,
  ) => {
    const before = view.selected?.version?.number ?? null;
    const envelope = await client.invoke('v1.drafts.save', {
      obligationKey: props.obligationKey,
      basedOn: before,
      edits: {},
      refill: change.refill ?? false,
      ...(change.mask && { mask: [...change.mask] }),
      idempotencyKey: crypto.randomUUID(),
    });
    if (envelope.ok) {
      live.replace(envelope.data, notice(envelope.data.selected?.version?.number ?? 1, before));
    } else {
      live.replace(view, envelope.error.message);
    }
  };
  /** Takes a proposal's words into its field as a new version (F5.3). */
  const accept = async (view: DraftsView, fieldId: string, proposal: ProposalView) => {
    const envelope = await client.invoke('v1.drafts.save', {
      obligationKey: props.obligationKey,
      basedOn: view.selected?.version?.number ?? null,
      edits: { [fieldId]: proposal.text },
      refill: false,
      accepted: [proposal.id],
      idempotencyKey: crypto.randomUUID(),
    });
    if (envelope.ok) {
      const n = envelope.data.selected?.version?.number ?? 1;
      live.replace(envelope.data, C.proposal.accepted(n));
    } else {
      live.replace(view, envelope.error.message);
    }
  };
  const dismiss = async (view: DraftsView, proposal: ProposalView) => {
    const envelope = await client.invoke('v1.drafts.dismissProposal', {
      obligationKey: props.obligationKey,
      proposalId: proposal.id,
      idempotencyKey: crypto.randomUUID(),
    });
    live.replace(
      envelope.ok ? envelope.data : view,
      envelope.ok ? C.proposal.dismissed : envelope.error.message,
    );
  };
  /** Asks for approval and shows whom it asked, or that Jira did not post the request (F6.2 R4). */
  const requestApproval = async (view: DraftsView) => {
    const version = view.selected?.version?.number;
    if (version === undefined) return;
    const envelope = await client.invoke('v1.drafts.requestApproval', {
      obligationKey: props.obligationKey,
      version,
      idempotencyKey: crypto.randomUUID(),
    });
    if (!envelope.ok) {
      live.replace(view, envelope.error.message);
      return;
    }
    const { drafts, notified } = envelope.data;
    const name = (id: string) => drafts.people.find((p) => p.accountId === id)?.displayName ?? id;
    const asked = drafts.selected?.approval?.requested?.mentioned.map(name).join(', ') ?? '';
    live.replace(drafts, notified ? C.approval.askedFrom(asked) : C.approval.notNotified);
  };
  const openDialog = (dialog: PanelDialog, view: DraftsView) => {
    void platform.openModal({
      context: { v: 1, dialog, board: props.board, drafts: view },
      size: 'medium',
      onClose: (payload) => {
        const result = draftsModalResultSchema.safeParse(payload);
        if (result.success) live.replace(result.data.drafts, result.data.notice);
      },
    });
  };
  return (
    <Stack space="space.150">
      <Inline space="space.100" spread="space-between" alignBlock="center" shouldWrap>
        <Text as="p" weight="bold">
          {props.title}
        </Text>
        <Button appearance="subtle" spacing="compact" onClick={props.onBack}>
          {C.back}
        </Button>
      </Inline>
      <QueryBoundary query={live.query} loading={<LoadingSkeleton lines={4} />}>
        {(initial) => {
          const view = live.view ?? initial;
          const { selected } = view;
          if (!selected) return null;
          return (
            <Stack space="space.150">
              {live.notice !== null && <Notice text={live.notice} onDismiss={live.dismissNotice} />}
              <DraftForm
                view={view}
                selected={selected}
                onEdit={(fieldId) => {
                  openDialog(
                    { kind: 'draftField', obligationKey: props.obligationKey, fieldId },
                    view,
                  );
                }}
                onCompare={() => {
                  openDialog({ kind: 'draftCompare', obligationKey: props.obligationKey }, view);
                }}
                onReview={() => {
                  openDialog({ kind: 'draftApprove', obligationKey: props.obligationKey }, view);
                }}
                onReviewWaived={() => {
                  openDialog(
                    {
                      kind: 'draftApprove',
                      obligationKey: props.obligationKey,
                      waiveFourEyes: true,
                    },
                    view,
                  );
                }}
                onRequest={() => requestApproval(view)}
                onWithdraw={(role) => {
                  openDialog(
                    { kind: 'draftWithdraw', obligationKey: props.obligationKey, role },
                    view,
                  );
                }}
                filed={Boolean(
                  props.board.obligations.find((o) => o.key === props.obligationKey)?.submission,
                )}
                onRefill={() =>
                  saveAndShow(view, { refill: true }, (n, before) =>
                    n === before ? C.done.nothingToRefill : C.done.refilled(n),
                  )
                }
                onMask={(fieldId) => {
                  void saveAndShow(view, { mask: [fieldId] }, (n) => C.done.masked(n));
                }}
                proposals={{
                  nameOf: (id) =>
                    view.people.find((p) => p.accountId === id)?.displayName ?? C.proposal.someone,
                  onAccept: (fieldId, proposal) => accept(view, fieldId, proposal),
                  onDismiss: (proposal) => dismiss(view, proposal),
                }}
                filing={(missingRequired) =>
                  selected.version && (
                    <FileNotice
                      obligationKey={props.obligationKey}
                      version={selected.version}
                      missingRequired={missingRequired}
                      obligation={props.board.obligations.find(
                        (o) => o.key === props.obligationKey,
                      )}
                      onRecord={() => {
                        const { number, contentHash } = selected.version ?? {};
                        if (number === undefined || contentHash === undefined) return;
                        const approval = selected.approval;
                        const missingOn = (n: number) =>
                          approval?.required.filter(
                            (role) =>
                              !approval.approvals.some((a) => a.role === role && a.version === n),
                          ) ?? [];
                        const unapproved = missingOn(number);
                        // A newer version may have been saved after the approved one was sent.
                        const approved =
                          unapproved.length > 0
                            ? selected.versions.findLast(
                                (v) => v.number < number && missingOn(v.number).length === 0,
                              )
                            : undefined;
                        props.onDialog({
                          kind: 'submit',
                          obligationKey: props.obligationKey,
                          draft: { version: number, contentHash },
                          // The roles still to approve this version, which the dialog asks about (F6 A5).
                          ...(approval && { unapproved }),
                          ...(approved && {
                            approvedDraft: {
                              version: approved.number,
                              contentHash: approved.contentHash,
                            },
                          }),
                        });
                      }}
                    />
                  )
                }
              />
            </Stack>
          );
        }}
      </QueryBoundary>
    </Stack>
  );
}
