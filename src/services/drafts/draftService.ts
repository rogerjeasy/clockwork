import type { DraftsView, InputOf, OutputOf, Role } from '@clockwork/shared';
import { boardOrder } from '@clockwork/shared/clock';
import type { Template } from '@clockwork/shared/rules';
import { allowsDraft } from '../../domain/access/policy';
import { movesWithClock } from '../../domain/classify/facts';
import { applyEdits, compose, type ComposerField } from '../../domain/drafts/compose';
import { maskFindings, scanForRedaction } from '../../domain/drafts/redaction';
import type { DraftVersion } from '../../domain/drafts/draft';
import { fillReport } from '../../domain/drafts/fill';
import { latestDraft } from '../../domain/drafts/stored';
import { filedBaseline } from '../../domain/drafts/filedBaseline';
import { contentHash, diffFields } from '../../domain/drafts/versions';
import { evaluate } from '../../domain/evaluate';
import { canonicalJson, type Hasher } from '../../domain/evidence/chain';
import type { RecordChange } from '../../domain/evidence/changes';
import { obligationTitle, type ObligationView } from '../../domain/obligations/view';
import { templateReportFor } from '../../domain/rules/builtin';
import { NotFoundError, PermissionError, RuleError, ValidationError } from '../../platform/errors';
import type { BoardEventsPort } from '../../ports/boardEvents';
import type { CommentPort } from '../../ports/comments';
import type { NoticeRendererPort } from '../../ports/noticeRenderer';
import type { JiraUser } from '../../ports/jira';
import { tracksContract } from '../clocks/rules';
import { appendOnce, withoutKey } from '../incident/appendOnce';
import {
  createIncidentReader,
  type IncidentReaderDeps,
  type IncidentSnapshot,
} from '../incident/incidentReader';
import {
  approvalsFor,
  missingApprovals,
  type ApprovalRequest,
} from '../../domain/drafts/approvals';
import { approvalChange, approvalStatus, approvalView, withdrawalChange } from './approval';
import {
  approversToAsk,
  nobodyToAsk,
  requestChange,
  requestComment,
  requestable,
} from './approvalRequest';
import { noticeChanges, type NoticeChanges } from './changes';
import { selectedView, wireValue } from './draftView';
import { exportable, exportDocument, noticeFile, type Notice } from './noticeFile';
import { draftSourcesFor } from './sources';
import {
  acceptedBy,
  dismissalChange,
  proposalChange,
  proposalViews,
  waitingOn,
  type ProposalInput,
} from './proposalRules';
import type { TextProposal } from '../../domain/drafts/proposals';
import { effectiveAwareness } from '../../domain/awareness/effective';

export interface DraftServiceDeps extends IncidentReaderDeps {
  readonly templates: readonly Template[];
  readonly newId: () => string;
  readonly sha256: Hasher;
  readonly events: BoardEventsPort;
  readonly renderer: NoticeRendererPort;
  /** Internal comments, posted as the app, that ask for approval (F6.2 R2). */
  readonly comments: CommentPort;
}

/** The Drafts tab of one incident (PRODUCT.md F5). */
export interface DraftService {
  get(issueKey: string, accountId: string, obligationKey: string | null): Promise<DraftsView>;
  save(issueKey: string, accountId: string, input: InputOf<'v1.drafts.save'>): Promise<DraftsView>;
  compare(
    issueKey: string,
    accountId: string,
    input: InputOf<'v1.drafts.compare'>,
  ): Promise<OutputOf<'v1.drafts.compare'>>;
  /** What changed in a notice since filed text, for the agent (F8); reads only. */
  changes(issueKey: string, accountId: string, obligationKey: string): Promise<NoticeChanges>;
  /**
   * Records words an agent proposed for one narrative field (F5.3), as
   * evidence; nothing in the notice changes until a person accepts them.
   */
  propose(
    issueKey: string,
    accountId: string,
    obligationKey: string,
    input: ProposalInput,
  ): Promise<{ readonly proposal: TextProposal; readonly awarenessAt: string }>;
  /** Turns a waiting proposal down (F5.3), as evidence. */
  dismissProposal(
    issueKey: string,
    accountId: string,
    input: InputOf<'v1.drafts.dismissProposal'>,
  ): Promise<DraftsView>;
  /** Approves the latest saved version in one role, as evidence (F6 A1–A4). */
  approve(
    issueKey: string,
    accountId: string,
    input: InputOf<'v1.drafts.approve'>,
  ): Promise<DraftsView>;
  /** Takes back the caller's own approval before filing (F6.2 R1). */
  withdrawApproval(
    issueKey: string,
    accountId: string,
    input: InputOf<'v1.drafts.withdrawApproval'>,
  ): Promise<DraftsView>;
  /** Asks who could approve the latest version, in an internal comment (F6.2 R2). */
  requestApproval(
    issueKey: string,
    accountId: string,
    input: InputOf<'v1.drafts.requestApproval'>,
  ): Promise<OutputOf<'v1.drafts.requestApproval'>>;
  /** A saved version as a file, recorded as evidence (F5.2 E1, E2). */
  export(
    issueKey: string,
    accountId: string,
    input: InputOf<'v1.drafts.export'>,
  ): Promise<OutputOf<'v1.drafts.export'>>;
}

const STALE =
  'Someone saved a newer version of this notice. Reopen it to see their changes, then save again.';
const NO_TEMPLATE = 'Clockwork has no template for this notice yet.';
const SAME_WORDS =
  'The notice already holds these words. Dismiss the proposal instead, or change the text before accepting it.';

function shortCounterpart(obligation: ObligationView): string {
  const { counterpart } = obligation;
  if (counterpart.kind === 'regulator') return counterpart.shortName;
  return counterpart.kind === 'party' ? counterpart.name : counterpart.regulator;
}

export function createDraftService(deps: DraftServiceDeps): DraftService {
  const reader = createIncidentReader(deps);

  function obligationsOf(snapshot: IncidentSnapshot): readonly ObligationView[] {
    if (!snapshot.profile) return [];
    return evaluate({
      profile: snapshot.profile,
      regimes: deps.regimes,
      incident: {
        awarenessAt: effectiveAwareness(snapshot.issue.createdAt, snapshot.records),
        ...snapshot.records,
      },
      now: snapshot.now,
    }).obligations.filter((o) => o.state !== 'not_required');
  }

  const mayDraft = (snapshot: IncidentSnapshot, o: ObligationView) =>
    allowsDraft(snapshot.access, o.decisionKind, tracksContract(o));

  /** The obligation's notice, checked: it exists, the caller may draft it, Clockwork can. */
  function noticeOf(snapshot: IncidentSnapshot, obligationKey: string): Notice {
    const { profile } = snapshot;
    const obligation = obligationsOf(snapshot).find((o) => o.key === obligationKey);
    // Without a profile no obligation exists, so both read as "not owed".
    if (!profile || !obligation)
      throw new NotFoundError('This notice is not one this incident owes.');
    if (!mayDraft(snapshot, obligation)) throw new PermissionError();
    const found = templateReportFor(deps.templates, obligation.regime.id, obligation.kind);
    if (!found) throw new NotFoundError(NO_TEMPLATE);
    return { profile, obligation, ...found };
  }

  function composed(snapshot: IncidentSnapshot, notice: Notice) {
    const classification = reader.classificationOf(snapshot);
    const sources = draftSourcesFor({
      issue: snapshot.issue,
      profile: notice.profile,
      regimes: deps.regimes,
      records: snapshot.records,
      impact: reader.impactOf(snapshot),
      classification,
      obligation: notice.obligation,
    });
    const filled = fillReport({ template: notice.template, report: notice.report, sources });
    const versions = snapshot.drafts.filter((d) => d.obligationKey === notice.obligation.key);
    const moving = new Set(
      classification.facts.filter(movesWithClock).map((f) => `fact.${f.path}`),
    );
    const saved = latestDraft(versions, notice.obligation.key);
    return { sources, versions, fields: compose(filled, saved, moving) };
  }

  const subjectOf = (snapshot: IncidentSnapshot, notice: Notice) => ({
    ...notice,
    versions: snapshot.drafts.filter((d) => d.obligationKey === notice.obligation.key),
    approvals: snapshot.approvals,
    withdrawals: snapshot.withdrawals,
    requests: snapshot.requests,
    // A drill rehearses the real control, so its four-eyes is never waived (ADR-52).
    demo: snapshot.demo === true && !snapshot.records.drill,
  });

  async function view(
    snapshot: IncidentSnapshot,
    accountId: string,
    obligationKey: string | null,
  ): Promise<DraftsView> {
    const allowed = obligationsOf(snapshot)
      .filter((o) => mayDraft(snapshot, o))
      // A notice still waiting for its decision cannot be filed yet, so those
      // with a clock to meet come first; the board ranks decisions first.
      .toSorted(
        (a, b) =>
          Number(a.state === 'needs_decision') - Number(b.state === 'needs_decision') ||
          boardOrder(a, b),
      );
    const notice = obligationKey === null ? null : noticeOf(snapshot, obligationKey);
    const selected = notice && { notice, ...composed(snapshot, notice) };
    const mine = <T extends { readonly obligationKey: string }>(list: readonly T[]) =>
      selected ? list.filter((x) => x.obligationKey === selected.notice.obligation.key) : [];
    const approvers = [
      ...mine(snapshot.approvals).map((a) => a.by),
      ...mine(snapshot.withdrawals).map((w) => w.by),
      ...mine(snapshot.requests).flatMap((r) => [r.by, ...r.mentioned]),
      // Whoever ran the agent behind a waiting proposal (F5.3).
      ...(selected ? waitingOn(snapshot, selected.notice.obligation.key) : []).map((p) => p.by),
    ];
    const savers = [
      ...new Set([...(selected?.versions.map((v) => v.savedBy) ?? []), ...approvers]),
    ];
    // Names are a courtesy: the draft shows without them.
    const people: readonly JiraUser[] =
      savers.length === 0 ? [] : await deps.jira.getUsers(savers).catch(() => []);
    const entities = snapshot.profile?.entities ?? [];
    return {
      issueKey: snapshot.issue.key,
      generatedAt: snapshot.now,
      obligations: allowed.map((o) => ({
        key: o.key,
        title: obligationTitle(o),
        counterpart: shortCounterpart(o),
        entityName: entities.find((e) => e.id === o.entityId)?.name ?? null,
        state: o.state,
        dueAt: o.dueAt,
        awaitingDecision: o.awaitingDecision,
        hasTemplate: templateReportFor(deps.templates, o.regime.id, o.kind) !== null,
        latestVersion: latestDraft(snapshot.drafts, o.key)?.version ?? null,
        approval: approvalStatus(o, latestDraft(snapshot.drafts, o.key), snapshot.approvals),
      })),
      selected: selected && {
        ...selectedView({
          obligationKey: selected.notice.obligation.key,
          template: selected.notice.template,
          report: selected.notice.report,
          fields: selected.fields,
          sources: selected.sources,
          versions: selected.versions,
          proposals: proposalViews(snapshot, selected.notice.obligation.key),
        }),
        approval: approvalView(
          subjectOf(snapshot, selected.notice),
          accountId,
          snapshot.access.roles,
          snapshot.now,
        ),
      },
      people: people.map(({ accountId, displayName }) => ({ accountId, displayName })),
    };
  }

  function draftChange(
    snapshot: IncidentSnapshot,
    accountId: string,
    input: InputOf<'v1.drafts.save'>,
  ): RecordChange | null {
    const notice = noticeOf(snapshot, input.obligationKey);
    const { fields, versions } = composed(snapshot, notice);
    const latest = versions.at(-1) ?? null;
    if ((latest?.version ?? null) !== input.basedOn) throw new RuleError(STALE);
    const shapes = Object.fromEntries(notice.template.fields.map((f) => [f.id, f]));
    const edits = { ...input.edits, ...masked(fields, input.mask ?? []) };
    const accepted = acceptedBy(
      waitingOn(snapshot, notice.obligation.key),
      input.accepted ?? [],
      edits,
    );
    const result = applyEdits(fields, shapes, edits, input.refill);
    if ('problem' in result) throw new ValidationError(result.problem);
    const template = {
      id: notice.template.regime,
      version: notice.template.version,
      report: notice.report.id,
    };
    // Saving what is already the latest version records nothing new; the same
    // values on a new edition of the form are a new version (F5.2 E1).
    if (
      latest &&
      canonicalJson({ template: latest.template, fields: latest.fields }) ===
        canonicalJson({ template, fields: result.fields })
    ) {
      // Taking in a proposal whose words the notice already holds changes nothing to save.
      if (accepted.length > 0) throw new ValidationError(SAME_WORDS);
      return null;
    }
    const obligationKey = notice.obligation.key;
    const draft: DraftVersion = {
      id: deps.newId(),
      obligationKey,
      version: (latest?.version ?? 0) + 1,
      template,
      fields: result.fields,
      contentHash: contentHash({ obligationKey, template }, result.fields, deps.sha256),
      savedBy: accountId,
      savedAt: snapshot.now,
      ...(accepted.length > 0 && { accepted }),
    };
    return { kind: 'draft', draft };
  }

  /** Masked text for each field asked for (F5 D7): what was flagged becomes a note of what was removed. */
  function masked(
    fields: readonly ComposerField[],
    ids: readonly string[],
  ): Record<string, string> {
    return Object.fromEntries(
      ids.map((id) => {
        const field = fields.find((f) => f.fieldId === id);
        if (typeof field?.value !== 'string') {
          throw new ValidationError(`Field ${id} has no text to mask.`);
        }
        const contact = field.definition.contact ?? false;
        return [id, maskFindings(field.value, scanForRedaction(field.value, { contact }))];
      }),
    );
  }

  /**
   * Who holds the roles still missing on the version, asked before recording so
   * a request nobody could answer is never made (R5).
   */
  async function holdersToAsk(
    issueKey: string,
    accountId: string,
    input: InputOf<'v1.drafts.requestApproval'>,
  ): Promise<{ readonly accounts: readonly string[]; readonly roles: readonly Role[] }> {
    const snapshot = await reader.read(issueKey, accountId);
    const { obligation } = noticeOf(snapshot, input.obligationKey);
    const roles = missingApprovals(
      obligation.approvals,
      snapshot.approvals,
      obligation.key,
      input.version,
    );
    const accounts = await deps.access.holders({ projectKey: snapshot.issue.projectKey, roles });
    return { accounts, roles };
  }

  return {
    async get(issueKey, accountId, obligationKey) {
      return view(await reader.read(issueKey, accountId), accountId, obligationKey);
    },

    save(issueKey, accountId, input) {
      return appendOnce(deps, {
        load: () => reader.read(issueKey, accountId),
        idempotencyKey: input.idempotencyKey,
        request: { issueKey, ...withoutKey('draft', input) },
        actor: accountId,
        change: (snapshot) => draftChange(snapshot, accountId, input),
        answer: (snapshot) => view(snapshot, accountId, input.obligationKey),
      });
    },

    async propose(issueKey, accountId, obligationKey, input) {
      const id = deps.newId();
      // An agent's retry sends the same words: the same request answers once.
      const idempotencyKey = deps
        .sha256(canonicalJson({ issueKey, accountId, obligationKey, ...input }))
        .slice(0, 32);
      const snapshot = await appendOnce(deps, {
        load: () => reader.read(issueKey, accountId),
        idempotencyKey: `proposal-${idempotencyKey}`,
        request: { issueKey, kind: 'draft_proposed', obligationKey, ...input },
        actor: accountId,
        change: (current) => {
          const notice = noticeOf(current, obligationKey);
          const { fields } = composed(current, notice);
          return proposalChange({
            template: notice.template,
            reportFieldIds: fields.map((f) => f.fieldId),
            obligationKey: notice.obligation.key,
            input,
            id,
            by: accountId,
            at: current.now,
          });
        },
        answer: (current) => Promise.resolve(current),
      });
      const proposal = snapshot.proposals.findLast(
        (p) =>
          p.obligationKey === obligationKey && p.fieldId === input.fieldId && p.text === input.text,
      );
      if (!proposal) throw new NotFoundError('The proposal could not be read back.');
      return {
        proposal,
        awarenessAt: effectiveAwareness(snapshot.issue.createdAt, snapshot.records),
      };
    },

    dismissProposal(issueKey, accountId, input) {
      return appendOnce(deps, {
        load: () => reader.read(issueKey, accountId),
        idempotencyKey: input.idempotencyKey,
        request: { issueKey, ...withoutKey('draft_proposal_dismissed', input) },
        actor: accountId,
        change: (snapshot) => {
          const notice = noticeOf(snapshot, input.obligationKey);
          return dismissalChange(
            waitingOn(snapshot, notice.obligation.key),
            input.proposalId,
            accountId,
            snapshot.now,
          );
        },
        answer: (snapshot) => view(snapshot, accountId, input.obligationKey),
      });
    },

    async compare(issueKey, accountId, input) {
      const snapshot = await reader.read(issueKey, accountId);
      const notice = noticeOf(snapshot, input.obligationKey);
      const versions = snapshot.drafts.filter((d) => d.obligationKey === notice.obligation.key);
      const from = versions.find((v) => v.version === input.from);
      const to = versions.find((v) => v.version === input.to);
      if (!from || !to) throw new NotFoundError('This version of the notice does not exist.');
      return {
        changes: diffFields(from.fields, to.fields, notice.template.fields).map((change) => ({
          ...change,
          before: wireValue(change.before),
          after: wireValue(change.after),
        })),
      };
    },

    async changes(issueKey, accountId, obligationKey) {
      const snapshot = await reader.read(issueKey, accountId);
      const notice = noticeOf(snapshot, obligationKey);
      const { fields, versions } = composed(snapshot, notice);
      const baseline = filedBaseline(
        notice.obligation,
        obligationsOf(snapshot),
        snapshot.records.submissions,
        snapshot.drafts,
      );
      // The earlier notice's text goes only to someone who may read that notice too.
      if (baseline && !mayDraft(snapshot, baseline.obligation)) throw new PermissionError();
      return noticeChanges({
        fields,
        baseline,
        currentVersion: versions.at(-1)?.version ?? null,
      });
    },

    approve(issueKey, accountId, input) {
      return appendOnce(deps, {
        load: () => reader.read(issueKey, accountId),
        idempotencyKey: input.idempotencyKey,
        request: { issueKey, ...withoutKey('draft.approve', input) },
        actor: accountId,
        change: (snapshot) =>
          approvalChange(
            subjectOf(snapshot, noticeOf(snapshot, input.obligationKey)),
            accountId,
            snapshot.access.roles,
            input,
            { id: deps.newId(), at: snapshot.now },
          ),
        answer: (snapshot) => view(snapshot, accountId, input.obligationKey),
      });
    },

    withdrawApproval(issueKey, accountId, input) {
      return appendOnce(deps, {
        load: () => reader.read(issueKey, accountId),
        idempotencyKey: input.idempotencyKey,
        request: { issueKey, ...withoutKey('draft.withdrawApproval', input) },
        actor: accountId,
        change: (snapshot) =>
          withdrawalChange(
            subjectOf(snapshot, noticeOf(snapshot, input.obligationKey)),
            accountId,
            input,
            { id: deps.newId(), at: snapshot.now },
          ),
        answer: (snapshot) => view(snapshot, accountId, input.obligationKey),
      });
    },

    async requestApproval(issueKey, accountId, input) {
      // A retry answers from the record before any rule or Jira search (docs/standards/api.md).
      const applied = await deps.incidents.findApplied(input.idempotencyKey);
      const holders = applied
        ? { accounts: [], roles: [] }
        : await holdersToAsk(issueKey, accountId, input);
      let candidate: ApprovalRequest | undefined;
      const { drafts, final } = await appendOnce(deps, {
        load: () => reader.read(issueKey, accountId),
        idempotencyKey: input.idempotencyKey,
        request: { issueKey, ...withoutKey('draft.requestApproval', input) },
        actor: accountId,
        change: (snapshot) => {
          const subject = subjectOf(snapshot, noticeOf(snapshot, input.obligationKey));
          const found = requestable(subject, input.version, snapshot.now);
          if ('refusal' in found) throw found.refusal;
          const mentioned = approversToAsk(subject, found.version, holders.accounts, accountId);
          if (mentioned.length === 0) throw nobodyToAsk(holders.roles);
          const change = requestChange(subject, input.version, mentioned, {
            id: deps.newId(),
            by: accountId,
            at: snapshot.now,
          });
          candidate = change.request;
          return change;
        },
        answer: async (snapshot) => ({
          drafts: await view(snapshot, accountId, input.obligationKey),
          final: snapshot,
        }),
      });
      // Only the call whose request the record holds posts its comment: a retry, or
      // a duplicate that lost the race, answers from the record and never asks twice (R4).
      const ours = final.requests.find((r) => r.id === candidate?.id);
      if (!ours) {
        const recorded = final.requests.findLast(
          (r) =>
            r.obligationKey === input.obligationKey &&
            r.version === input.version &&
            r.by === accountId,
        );
        return { drafts, notified: recorded?.notified ?? true };
      }
      try {
        const notice = noticeOf(final, input.obligationKey);
        await deps.comments.addInternal(
          final.issue.id,
          requestComment(ours, notice.obligation, { drill: final.records.drill !== undefined }),
        );
        return { drafts, notified: true };
      } catch {
        // Nobody was asked: the record says so, so the tab and the cooldown tell the truth.
        const marked = await appendOnce(deps, {
          load: () => reader.read(issueKey, accountId),
          idempotencyKey: `unposted:${ours.id}`,
          request: { issueKey, action: 'draft.requestUnposted', requestId: ours.id },
          actor: accountId,
          change: (snapshot) => ({
            kind: 'approval_request_unposted',
            requestId: ours.id,
            at: snapshot.now,
          }),
          answer: (snapshot) => view(snapshot, accountId, input.obligationKey),
        });
        return { drafts: marked, notified: false };
      }
    },

    export(issueKey, accountId, input) {
      return appendOnce(deps, {
        load: () => reader.read(issueKey, accountId),
        idempotencyKey: input.idempotencyKey,
        request: { issueKey, ...withoutKey('draft.export', input) },
        actor: accountId,
        announce: false,
        change: (snapshot) => {
          const found = exportable(
            noticeOf(snapshot, input.obligationKey),
            snapshot,
            input.version,
          );
          const doc = exportDocument(snapshot, found, (id) => id);
          return {
            kind: 'draft_exported',
            exported: {
              id: deps.newId(),
              obligationKey: input.obligationKey,
              version: doc.version,
              contentHash: doc.contentHash,
              format: input.format,
              masked: doc.masked,
              by: accountId,
              at: snapshot.now,
            },
          };
        },
        answer: async (snapshot) => {
          const found = exportable(
            noticeOf(snapshot, input.obligationKey),
            snapshot,
            input.version,
          );
          const named = [
            found.version.savedBy,
            ...approvalsFor(
              snapshot.approvals,
              found.version.obligationKey,
              found.version.version,
            ).map((a) => a.by),
          ];
          // Names are a courtesy: the file carries the account id without them.
          const people: readonly JiraUser[] = await deps.jira
            .getUsers([...new Set(named)])
            .catch(() => []);
          const name = (id: string) => people.find((p) => p.accountId === id)?.displayName ?? id;
          return noticeFile(exportDocument(snapshot, found, name), input.format, deps.renderer);
        },
      });
    },
  };
}
