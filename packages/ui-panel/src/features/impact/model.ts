import type { Board, ImpactView, ObligationState } from '@clockwork/shared';
import {
  DATA_CATEGORY_LABELS,
  type ImpactCustomer,
  type ImpactGap,
} from '@clockwork/shared/impact';
import { formatDual } from '@clockwork/shared/time';
import { COPY } from '@clockwork/ui-shared';
import { IMPACT_COPY } from '../../copy';

const C = IMPACT_COPY;

/** One summary sentence and where its facts came from (DESIGN.md principle 4). */
export interface SummaryLine {
  readonly key: string;
  readonly text: string;
  readonly source: string;
}

export interface ReadingContext {
  readonly zone: string;
  readonly locale: string;
}

type Contract = ImpactCustomer['contracts'][number];

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** The display name of an account id the view mentions, or the id itself. */
export function personName(view: ImpactView, accountId: string): string {
  return view.people.find((person) => person.accountId === accountId)?.displayName ?? accountId;
}

/** The country's name in the reader's language, such as `Germany` for `DE`. */
export function countryName(code: string, locale: string): string {
  return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
}

/** "A, B and C" in the reader's language. */
export function listOf(items: readonly string[], locale: string): string {
  return new Intl.ListFormat(locale, { type: 'conjunction' }).format(items);
}

/** The summary sentences of the Impact tab; none without an entity profile. */
export function summaryLines(view: ImpactView, reading: ReadingContext): SummaryLine[] {
  const { impact } = view;
  if (impact === null) return [];
  const { summary } = impact;
  const lines: SummaryLine[] = [
    {
      key: 'services',
      text: C.services(summary.services.total, summary.services.critical),
      source: impact.recorded
        ? C.source.recorded(
            personName(view, impact.recorded.by),
            formatDual(impact.recorded.at, reading.zone),
          )
        : C.source.notRecorded,
    },
    {
      key: 'customers',
      text:
        summary.customers.total === 0
          ? C.noCustomers
          : C.customers(
              summary.customers.total,
              summary.customers.countries,
              summary.customers.euMemberStates,
            ),
      source: `${C.source.catalogue} · ${C.source.organizations}`,
    },
    {
      key: 'data',
      text:
        impact.dataCategories.length === 0
          ? C.noData
          : C.data(
              impact.dataCategories
                .map(({ category }) => lowerFirst(DATA_CATEGORY_LABELS[category].label))
                .join(', '),
            ),
      source: C.source.catalogue,
    },
  ];
  if (summary.contracts.firstDueAt !== null) {
    lines.push({
      key: 'contracts',
      text: C.contracts(
        summary.contracts.total,
        formatDual(summary.contracts.firstDueAt, reading.zone),
      ),
      source: C.source.catalogue,
    });
  }
  if (impact.regulators.length > 0) {
    const names = impact.regulators.map((r) =>
      r.shortName === r.regimeShortName ? r.shortName : `${r.shortName} (${r.regimeShortName})`,
    );
    lines.push({
      key: 'regulators',
      text: C.regulators(names.join(', ')),
      source: C.source.profile,
    });
  }
  if (impact.upcoming.length > 0) {
    const items = impact.upcoming.map((r) =>
      r.pending
        ? COPY.regime.awaiting(r.regimeShortName)
        : C.upcomingItem(r.regimeShortName, r.effectiveFrom),
    );
    lines.push({ key: 'upcoming', text: C.upcoming(items.join(', ')), source: C.source.profile });
  }
  return lines;
}

function gapLine(
  gap: ImpactGap,
  view: ImpactView,
  names: (keys: readonly string[]) => string,
): string {
  const entity = (id: string) => view.impact?.entities.find((e) => e.id === id)?.name ?? id;
  switch (gap.kind) {
    case 'no_services_recorded':
      return C.gaps.no_services_recorded;
    case 'unknown_service':
      return C.gaps.unknown_service(gap.name);
    case 'unknown_entity':
      return C.gaps.unknown_entity(gap.serviceId, gap.entityId);
    case 'customer_country_unknown':
      return C.gaps.customer_country_unknown(names(gap.customerKeys));
    case 'organization_not_in_catalogue':
      return C.gaps.organization_not_in_catalogue(names(gap.customerKeys), gap.customerKeys.length);
    case 'organizations_unreadable':
      return C.gaps.organizations_unreadable;
    case 'regulator_missing':
      return C.gaps.regulator_missing(entity(gap.entityId), gap.regulator.toUpperCase());
  }
}

/** What Clockwork could not establish, in words, with the customers named. */
export function gapLines(view: ImpactView, locale = 'en-GB'): string[] {
  const customers = view.impact?.customers ?? [];
  const names = (keys: readonly string[]) =>
    listOf(
      keys.map((key) => customers.find((customer) => customer.key === key)?.name ?? key),
      locale,
    );
  return (view.impact?.gaps ?? []).map((gap) => gapLine(gap, view, names));
}

/** Contract clauses already tracked as obligations on the board, with each one's state (D16). */
export function trackedContracts(board: Board): ReadonlyMap<string, ObligationState> {
  return new Map(
    board.obligations.flatMap((obligation) =>
      obligation.source.kind === 'manual' && obligation.source.contractId !== undefined
        ? [[obligation.source.contractId, obligation.state] as const]
        : [],
    ),
  );
}

/** The Add obligation dialog, filled from a contract clause (design D8). */
export function noticePrefill(customer: ImpactCustomer, contract: Contract) {
  return {
    label: C.contract.noticeLabel(contract.reference),
    counterpart: customer.name,
    dueAt: contract.dueAt,
    contractId: contract.id,
  };
}
