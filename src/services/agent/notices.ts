import {
  agentObligationId,
  type BoardObligation,
  type DraftAnswer,
  type DraftsView,
  type NextAction,
  type WhatChangedAnswer,
} from '@clockwork/shared';
import type { Regime } from '@clockwork/shared/rules';
import { counterpartName, obligationTitle } from '../../domain/obligations/view';
import { NotFoundError, ValidationError } from '../../platform/errors';
import type { NoticeChanges } from '../drafts/changes';
import { AGENT_COPY } from './copy';
import { obligationsNextAction, ownerOf, regulatorZone, type Naming } from './obligations';
import { roleLabels, valueText, type Presenter } from './present';
import { findRegime } from './regime';

const plain = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * The obligation a model means by "the NIS2 early warning": matched on the
 * kind or the label, narrowed by regime. More than one match is refused with
 * each candidate's id, so the model can ask again without guessing.
 */
export function resolveNotice(
  issueKey: string,
  obligations: readonly BoardObligation[],
  target: { readonly kind: string; readonly regimeRef?: string | undefined },
  regimes: readonly Regime[],
): BoardObligation {
  const wanted = plain(target.kind);
  const regime = target.regimeRef === undefined ? null : plain(target.regimeRef);
  const regimeId =
    target.regimeRef === undefined ? null : findRegime(regimes, target.regimeRef)?.id;
  const matches = obligations.filter(
    (o) =>
      o.state !== 'not_required' &&
      (plain(o.kind) === wanted || plain(o.label).startsWith(wanted)) &&
      (regime === null || o.regime.id === regimeId || plain(o.regime.shortName) === regime),
  );
  const [only, ...others] = matches;
  if (!only) throw new NotFoundError(AGENT_COPY.errors.noSuchNotice(issueKey, target.kind));
  if (others.length > 0) {
    const choices = matches
      .map((o) => `${agentObligationId(issueKey, o.key)} (${obligationTitle(o)})`)
      .join('; ');
    throw new ValidationError(AGENT_COPY.errors.ambiguousNotice(issueKey, choices));
  }
  return only;
}

export const noticeRef = (issueKey: string, o: BoardObligation) => ({
  id: agentObligationId(issueKey, o.key),
  title: obligationTitle(o),
  counterpart: counterpartName(o),
});

type Selected = NonNullable<DraftsView['selected']>;
type DraftFacts = Omit<
  DraftAnswer,
  'generatedAt' | 'timeZone' | 'nextAction' | 'notes' | 'incident'
>;

/** The notice prefilled from the facts, each field with its sources and what is still missing. */
export function draftFacts(
  p: Presenter,
  issueKey: string,
  view: DraftsView,
  selected: Selected,
  o: BoardObligation,
  naming: Naming,
): DraftFacts {
  const zone = regulatorZone(o);
  const saved = selected.version;
  const approval = selected.approval;
  const when = (iso: string) => p.time(iso, zone).local;
  return {
    obligation: { ...noticeRef(issueKey, o), due: o.dueAt === null ? null : p.time(o.dueAt, zone) },
    form: {
      name: selected.template.name,
      report: selected.template.report.label,
      citation: selected.template.citation.ref,
    },
    saved: saved && {
      version: saved.number,
      at: p.time(saved.savedAt),
      by: naming.person(saved.savedBy) ?? AGENT_COPY.owner.unnamed,
    },
    approval: {
      status: view.obligations.find((row) => row.key === o.key)?.approval ?? 'not_required',
      required: roleLabels(approval?.required ?? []),
      given: roleLabels(
        (approval?.approvals ?? []).filter((a) => a.version === saved?.number).map((a) => a.role),
      ),
    },
    fields: selected.fields.map((field) => ({
      label: field.label,
      required: field.required,
      value: valueText(field.value, field.choices, field.type === 'datetime' ? when : undefined),
      origin: field.origin,
      sources: field.sources.map((source) => source.label),
      id: field.id,
      proposable: field.proposable ?? false,
    })),
    missingRequired: selected.fields
      .filter((field) => field.required === 'mandatory' && valueText(field.value) === null)
      .map((field) => ({
        field: field.label,
        supplyAt:
          field.missing.length === 0
            ? [AGENT_COPY.supplyAt.typed]
            : [...new Set(field.missing.map((m) => AGENT_COPY.supplyAt[m.supplyAt]))],
      })),
    open: AGENT_COPY.where.drafts(issueKey, obligationTitle(o)),
  };
}

/** Decide, fill, save, then the obligation's own next step (approve or file). */
export function draftNextAction(
  p: Presenter,
  issueKey: string,
  facts: DraftFacts,
  o: BoardObligation,
  regimes: readonly Regime[],
  naming: Naming,
): NextAction {
  const title = obligationTitle(o);
  const where = facts.open;
  if (o.awaitingDecision) return obligationsNextAction(p, issueKey, [o], regimes, naming);
  if (facts.missingRequired.length > 0) {
    const action = AGENT_COPY.next.fillFields(facts.missingRequired.length, title);
    return { action, owner: ownerOf(o, naming), where };
  }
  if (facts.saved === null) {
    return { action: AGENT_COPY.next.saveDraft(title), owner: ownerOf(o, naming), where };
  }
  return obligationsNextAction(p, issueKey, [o], regimes, naming);
}

type ChangeFacts = Omit<
  WhatChangedAnswer,
  'generatedAt' | 'timeZone' | 'nextAction' | 'notes' | 'incident'
>;

/** A notice's changes since filed text, every value in words. */
export function changeFacts(
  p: Presenter,
  issueKey: string,
  changes: NoticeChanges,
  o: BoardObligation,
): ChangeFacts {
  const zone = regulatorZone(o);
  const when = (iso: string) => p.time(iso, zone).local;
  const delta = (d: NoticeChanges['changes'][number]) => {
    const instant = d.type === 'datetime' ? when : undefined;
    return {
      field: d.label,
      before: valueText(d.before, d.choices, instant),
      after: valueText(d.after, d.choices, instant),
    };
  };
  return {
    obligation: noticeRef(issueKey, o),
    since: changes.since && {
      notice: changes.since.title,
      version: changes.since.version,
      filed: p.time(changes.since.submittedAt, zone),
    },
    currentVersion: changes.currentVersion,
    changes: changes.changes.map(delta),
    factsMoved: changes.moved.map((d) => {
      const { field, before, after } = delta(d);
      return { field, saved: before, now: after };
    }),
  };
}

/** Review the changes when there are any; otherwise the obligation's own next step. */
export function changesNextAction(
  p: Presenter,
  issueKey: string,
  facts: ChangeFacts,
  o: BoardObligation,
  regimes: readonly Regime[],
  naming: Naming,
): NextAction {
  if (facts.changes.length === 0 && facts.factsMoved.length === 0) {
    return obligationsNextAction(p, issueKey, [o], regimes, naming);
  }
  return {
    action: AGENT_COPY.next.reviewChanges(obligationTitle(o)),
    owner: ownerOf(o, naming),
    where: AGENT_COPY.where.drafts(issueKey, obligationTitle(o)),
  };
}
