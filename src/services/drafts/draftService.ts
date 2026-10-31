import type { DraftsView, InputOf, OutputOf } from '@clockwork/shared';
import { boardOrder } from '@clockwork/shared/clock';
import type { EntityProfile, Template, TemplateReport } from '@clockwork/shared/rules';
import { allowsDraft } from '../../domain/access/policy';
import { movesWithClock } from '../../domain/classify/facts';
import { applyEdits, compose, type ComposerField } from '../../domain/drafts/compose';
import { maskFindings, scanForRedaction } from '../../domain/drafts/redaction';
import type { DraftVersion } from '../../domain/drafts/draft';
import { noticeDocument, type NoticeDocument } from '../../domain/drafts/export';
import { fillReport } from '../../domain/drafts/fill';
import { latestDraft } from '../../domain/drafts/stored';
import { contentHash, diffFields } from '../../domain/drafts/versions';
import { evaluate } from '../../domain/evaluate';
import { canonicalJson, type Hasher } from '../../domain/evidence/chain';
import type { RecordChange } from '../../domain/evidence/changes';
import type { ObligationView } from '../../domain/obligations/view';
import { templateReportFor } from '../../domain/rules/builtin';
import { NotFoundError, PermissionError, RuleError, ValidationError } from '../../platform/errors';
import type { BoardEventsPort } from '../../ports/boardEvents';
import type { NoticeRendererPort } from '../../ports/noticeRenderer';
import type { JiraUser } from '../../ports/jira';
import { tracksContract } from '../clocks/rules';
import { appendOnce, withoutKey } from '../incident/appendOnce';
import {
  createIncidentReader,
  type IncidentReaderDeps,
  type IncidentSnapshot,
} from '../incident/incidentReader';
import { selectedView, wireValue } from './draftView';
import { noticeFile } from './noticeFile';
import { draftSourcesFor } from './sources';

export interface DraftServiceDeps extends IncidentReaderDeps {
  readonly templates: readonly Template[];
  readonly newId: () => string;
  readonly sha256: Hasher;
  readonly events: BoardEventsPort;
  readonly renderer: NoticeRendererPort;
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
const EARLIER_EDITION =
  'This version was saved on an earlier edition of the form. Refill from facts to save it on the current one, check it, then export.';

function shortCounterpart(obligation: ObligationView): string {
  const { counterpart } = obligation;
  if (counterpart.kind === 'regulator') return counterpart.shortName;
  return counterpart.kind === 'party' ? counterpart.name : counterpart.regulator;
}

function fullCounterpart(obligation: ObligationView): string {
  const { counterpart } = obligation;
  return counterpart.kind === 'regulator' ? counterpart.name : shortCounterpart(obligation);
}

const noticeTitle = (o: ObligationView) => `${o.regime.shortName} · ${o.label}`;

/** Names the first required fields still empty, so the person knows where to go. */
function missingMessage(ids: readonly string[]): string {
  const shown = ids.slice(0, 5).join(', ');
  const more = ids.length > 5 ? ` and ${String(ids.length - 5)} more` : '';
  return `Complete the required fields to export: ${shown}${more}.`;
}

interface Notice {
  readonly profile: EntityProfile;
  readonly obligation: ObligationView;
  readonly template: Template;
  readonly report: TemplateReport;
}

export function createDraftService(deps: DraftServiceDeps): DraftService {
  const reader = createIncidentReader(deps);

  function obligationsOf(snapshot: IncidentSnapshot): readonly ObligationView[] {
    if (!snapshot.profile) return [];
    return evaluate({
      profile: snapshot.profile,
      regimes: deps.regimes,
      incident: { awarenessAt: snapshot.issue.createdAt, ...snapshot.records },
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

  async function view(
    snapshot: IncidentSnapshot,
    obligationKey: string | null,
  ): Promise<DraftsView> {
    const allowed = obligationsOf(snapshot)
      .filter((o) => mayDraft(snapshot, o))
      .toSorted((a, b) => boardOrder(a, b));
    const notice = obligationKey === null ? null : noticeOf(snapshot, obligationKey);
    const selected = notice && { notice, ...composed(snapshot, notice) };
    const savers = [...new Set(selected?.versions.map((v) => v.savedBy) ?? [])];
    // Names are a courtesy: the draft shows without them.
    const people: readonly JiraUser[] =
      savers.length === 0 ? [] : await deps.jira.getUsers(savers).catch(() => []);
    const entities = snapshot.profile?.entities ?? [];
    return {
      issueKey: snapshot.issue.key,
      generatedAt: snapshot.now,
      obligations: allowed.map((o) => ({
        key: o.key,
        title: noticeTitle(o),
        counterpart: shortCounterpart(o),
        entityName: entities.find((e) => e.id === o.entityId)?.name ?? null,
        state: o.state,
        dueAt: o.dueAt,
        awaitingDecision: o.awaitingDecision,
        hasTemplate: templateReportFor(deps.templates, o.regime.id, o.kind) !== null,
        latestVersion: latestDraft(snapshot.drafts, o.key)?.version ?? null,
      })),
      selected:
        selected &&
        selectedView({
          obligationKey: selected.notice.obligation.key,
          template: selected.notice.template,
          report: selected.notice.report,
          fields: selected.fields,
          sources: selected.sources,
          versions: selected.versions,
        }),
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
    )
      return null;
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

  /** The saved version asked for, with its notice: the caller may draft it and it exists (F5.2 E1). */
  function exportable(snapshot: IncidentSnapshot, input: InputOf<'v1.drafts.export'>) {
    const notice = noticeOf(snapshot, input.obligationKey);
    const version = snapshot.drafts.find(
      (d) => d.obligationKey === notice.obligation.key && d.version === input.version,
    );
    if (!version) throw new NotFoundError('This version of the notice does not exist.');
    // The file must be the form the text was written for: labels, choices and
    // required fields all come from the template.
    if (
      version.template.version !== notice.template.version ||
      version.template.report !== notice.report.id
    ) {
      throw new RuleError(EARLIER_EDITION);
    }
    return { notice, version };
  }

  /** The export model of a saved version, refused while a required field is empty (F5.2 E4). */
  function exportDocument(
    snapshot: IncidentSnapshot,
    { notice, version }: ReturnType<typeof exportable>,
    savedByName: string,
  ): NoticeDocument {
    const { obligation } = notice;
    const doc = noticeDocument({
      template: notice.template,
      report: notice.report,
      version,
      context: {
        issueKey: snapshot.issue.key,
        obligationTitle: noticeTitle(obligation),
        counterpart: fullCounterpart(obligation),
        entityName: notice.profile.entities.find((e) => e.id === obligation.entityId)?.name ?? null,
        savedByName,
        zone: obligation.counterpart.kind === 'regulator' ? obligation.counterpart.zone : 'UTC',
        exportedAt: snapshot.now,
      },
    });
    if (doc.missingRequired.length > 0) throw new RuleError(missingMessage(doc.missingRequired));
    return doc;
  }

  return {
    async get(issueKey, accountId, obligationKey) {
      return view(await reader.read(issueKey, accountId), obligationKey);
    },

    save(issueKey, accountId, input) {
      return appendOnce(deps, {
        load: () => reader.read(issueKey, accountId),
        idempotencyKey: input.idempotencyKey,
        request: { issueKey, ...withoutKey('draft', input) },
        actor: accountId,
        change: (snapshot) => draftChange(snapshot, accountId, input),
        answer: (snapshot) => view(snapshot, input.obligationKey),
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

    export(issueKey, accountId, input) {
      return appendOnce(deps, {
        load: () => reader.read(issueKey, accountId),
        idempotencyKey: input.idempotencyKey,
        request: { issueKey, ...withoutKey('draft.export', input) },
        actor: accountId,
        announce: false,
        change: (snapshot) => {
          const found = exportable(snapshot, input);
          const doc = exportDocument(snapshot, found, found.version.savedBy);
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
          const found = exportable(snapshot, input);
          const saver = found.version.savedBy;
          // The name is a courtesy: the file carries the account id without it.
          const people: readonly JiraUser[] = await deps.jira.getUsers([saver]).catch(() => []);
          const name = people.find((p) => p.accountId === saver)?.displayName ?? saver;
          return noticeFile(exportDocument(snapshot, found, name), input.format, deps.renderer);
        },
      });
    },
  };
}
