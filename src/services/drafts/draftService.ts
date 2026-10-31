import type { DraftsView, InputOf, OutputOf } from '@clockwork/shared';
import { boardOrder } from '@clockwork/shared/clock';
import type { EntityProfile, Template, TemplateReport } from '@clockwork/shared/rules';
import { allowsDraft } from '../../domain/access/policy';
import { movesWithClock } from '../../domain/classify/facts';
import { applyEdits, compose, type ComposerField } from '../../domain/drafts/compose';
import { maskFindings, scanForRedaction } from '../../domain/drafts/redaction';
import type { DraftVersion } from '../../domain/drafts/draft';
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
import type { JiraUser } from '../../ports/jira';
import { tracksContract } from '../clocks/rules';
import { appendOnce, withoutKey } from '../incident/appendOnce';
import {
  createIncidentReader,
  type IncidentReaderDeps,
  type IncidentSnapshot,
} from '../incident/incidentReader';
import { selectedView, wireValue } from './draftView';
import { draftSourcesFor } from './sources';

export interface DraftServiceDeps extends IncidentReaderDeps {
  readonly templates: readonly Template[];
  readonly newId: () => string;
  readonly sha256: Hasher;
  readonly events: BoardEventsPort;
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
}

const STALE =
  'Someone saved a newer version of this notice. Reopen it to see their changes, then save again.';
const NO_TEMPLATE = 'Clockwork has no template for this notice yet.';

function shortCounterpart(obligation: ObligationView): string {
  const { counterpart } = obligation;
  if (counterpart.kind === 'regulator') return counterpart.shortName;
  return counterpart.kind === 'party' ? counterpart.name : counterpart.regulator;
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
        title: `${o.regime.shortName} · ${o.label}`,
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
    // Saving what is already the latest version records nothing new.
    if (latest && canonicalJson(latest.fields) === canonicalJson(result.fields)) return null;
    const template = {
      id: notice.template.regime,
      version: notice.template.version,
      report: notice.report.id,
    };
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
  };
}
