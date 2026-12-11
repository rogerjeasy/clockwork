import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ClassifyView, InputOf } from '@clockwork/shared';
import { BOARDS, CLASSIFY, RECURRING, type FakeHandlers } from '@clockwork/ui-shared/testing';
import { describe, expect, it, vi } from 'vitest';
import { CLASSIFY_COPY, PANEL_COPY } from '../../copy';
import { showPanel } from '../../testing/showPanel';

const C = CLASSIFY_COPY;

async function openClassify(view: ClassifyView, handlers: FakeHandlers = {}) {
  const shown = showPanel(BOARDS.fresh, {
    'v1.classify.get': () => ({ ok: true, data: view }),
    ...handlers,
  });
  await userEvent.click(await screen.findByRole('tab', { name: PANEL_COPY.tabs.classify }));
  return shown;
}

const card = (name: RegExp) => screen.findByRole('article', { name });

describe('issue panel: tab order (DESIGN.md §3)', () => {
  it('reads Clocks, Classify, Impact, Drafts, then Evidence for those who may draft and read the evidence', async () => {
    showPanel(BOARDS.fresh);
    await screen.findByRole('tab', { name: PANEL_COPY.tabs.clocks });
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      PANEL_COPY.tabs.clocks,
      PANEL_COPY.tabs.classify,
      PANEL_COPY.tabs.impact,
      PANEL_COPY.tabs.drafts,
      PANEL_COPY.tabs.evidence,
    ]);
  });
});

describe('issue panel: fact proposals in the Classify tab (ADR-49)', () => {
  const P = C.proposal;
  const proposalFor = (fact: string) => screen.findByRole('group', { name: P.label(fact) });

  it('shows each proposal beside its fact, with the quote, its source and who ran the agent', async () => {
    await openClassify(CLASSIFY.proposed);
    // The share of clients is unknown, so it would fold away; its proposal keeps it shown.
    const share = await proposalFor('Share of clients of the service affected');
    expect(within(share).getByText(P.value('18 %'))).toBeInTheDocument();
    expect(
      within(share).getByText('18% of our clients cannot take card payments'),
    ).toBeInTheDocument();
    expect(within(share).getByText(P.from.description)).toBeInTheDocument();
    expect(within(share).getByText(/^From an AI agent run by Maya Lind, /)).toBeInTheDocument();
    expect(within(share).queryByText(P.differs)).not.toBeInTheDocument();
    const downtime = await proposalFor('Service downtime');
    expect(within(downtime).getByText(P.differs)).toBeInTheDocument();
    expect(within(downtime).getByText(P.from.comment)).toBeInTheDocument();
  });

  it('accepts a proposal by recording its value with it', async () => {
    const record = vi.fn((payload: unknown) => {
      expect(payload).toMatchObject({
        path: 'incident.clientsAffectedPercent',
        entityId: 'northwind-payments',
        entry: { kind: 'value', value: 18 },
        note: null,
        proposalId: 'fact-proposal-1',
      } satisfies Partial<InputOf<'v1.facts.record'>>);
      return { ok: true as const, data: CLASSIFY.major };
    });
    await openClassify(CLASSIFY.proposed, { 'v1.facts.record': record });
    const share = await proposalFor('Share of clients of the service affected');
    await userEvent.click(
      within(share).getByRole('button', {
        name: P.accept('Share of clients of the service affected'),
      }),
    );
    expect(record).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByText(P.accepted('Share of clients of the service affected')),
    ).toBeInTheDocument();
  });

  it('dismisses a proposal, and says why when the server refuses', async () => {
    const dismiss = vi.fn((payload: unknown) => {
      expect(payload).toMatchObject({ proposalId: 'fact-proposal-2' });
      return {
        ok: false as const,
        error: {
          code: 'NOT_FOUND' as const,
          message: 'This proposal is no longer waiting.',
          retryable: false,
          requestId: 'r1',
        },
      };
    });
    await openClassify(CLASSIFY.proposed, { 'v1.facts.dismissProposal': dismiss });
    const downtime = await proposalFor('Service downtime');
    await userEvent.click(
      within(downtime).getByRole('button', { name: P.dismiss('Service downtime') }),
    );
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('This proposal is no longer waiting.')).toBeInTheDocument();
  });

  it('shows proposals without Accept or Dismiss to someone who may not enter facts', async () => {
    await openClassify({
      ...CLASSIFY.proposed,
      access: { ...CLASSIFY.proposed.access, canEnterFacts: false },
    });
    const share = await proposalFor('Share of clients of the service affected');
    expect(within(share).queryByRole('button', { name: /^Accept/ })).not.toBeInTheDocument();
  });
});

describe('issue panel: the Classify tab (DESIGN.md S3)', () => {
  it('says which facts DORA still needs, as an assessment, never a decision', async () => {
    await openClassify(CLASSIFY.demo);
    const dora = await card(/^DORA/);
    expect(within(dora).getByText(C.verdict.unknown)).toBeInTheDocument();
    expect(within(dora).getByText(C.assessmentNote)).toBeInTheDocument();
    // The quickest tests to settle come first; the rest fold away.
    expect(within(dora).getByRole('button', { name: C.enter('Duration') })).toBeInTheDocument();
    await userEvent.click(within(dora).getByRole('button', { name: /^Show \d+ more$/ }));
    expect(
      within(dora).getByRole('button', { name: C.enter('Service downtime') }),
    ).toBeInTheDocument();
  });

  it('lists each missing fact by its full name, beside a short Enter button', async () => {
    await openClassify(CLASSIFY.demo);
    const dora = await card(/^DORA/);
    // A long fact name inside a button was cut off in a 300 px panel; as text it wraps.
    const facts = within(dora).getByRole('list', { name: C.factsNeeded });
    const duration = within(facts)
      .getAllByRole('listitem')
      .find((item) => item.textContent.startsWith('Duration'));
    if (!duration) throw new Error('Duration is listed');
    const enter = within(duration).getByRole('button', { name: C.enter('Duration') });
    expect(enter).toHaveTextContent(C.enterShort);
  });

  it('shows every test with its status and its article', async () => {
    await openClassify(CLASSIFY.major);
    const dora = await card(/^DORA/);
    expect(within(dora).getByText(C.verdict.met('Major ICT-related incident'))).toBeInTheDocument();
    await userEvent.click(within(dora).getByRole('button', { name: C.showTests(8) }));
    const geography = within(dora)
      .getAllByRole('listitem')
      .find((item) => item.textContent.includes('two or more Member States'));
    if (!geography) throw new Error('the geography test is listed');
    expect(within(geography).getByText(C.status.met)).toBeInTheDocument();
    expect(
      within(geography).getByRole('link', {
        // Atlaskit adds "(opens new window)" to the link's name.
        name: /^CDR \(EU\) 2024\/1772 Art\. 9\(4\) \(geographical spread\)/,
      }),
    ).toHaveAttribute('href', 'https://eur-lex.europa.eu/eli/reg_del/2024/1772/oj');
  });

  it('lays out the factors for a judgement regime, and what they point towards', async () => {
    await openClassify(CLASSIFY.demo);
    const gdpr = await card(/^GDPR/);
    expect(within(gdpr).getByText(C.verdict.judgement)).toBeInTheDocument();
    expect(
      within(gdpr).getByText(C.pointsTowards("Risk to individuals' rights and freedoms")),
    ).toBeInTheDocument();
  });

  it('enters a fact in a dialog, and shows the new assessment', async () => {
    const record = vi.fn((payload: unknown) => {
      expect(payload).toMatchObject({
        path: 'incident.downtimeHours',
        entityId: 'northwind-payments',
        entry: { kind: 'value', value: 3 },
        note: null,
      } satisfies Partial<InputOf<'v1.facts.record'>>);
      return { ok: true as const, data: CLASSIFY.major };
    });
    const { opened } = await openClassify(CLASSIFY.demo, { 'v1.facts.record': record });
    const dora = await card(/^DORA/);
    await userEvent.click(within(dora).getByRole('button', { name: /^Show \d+ more$/ }));
    await userEvent.click(within(dora).getByRole('button', { name: C.enter('Service downtime') }));
    expect(opened.at(-1)?.size).toBe('medium');
    const dialog = await screen.findByRole('form', { name: 'Service downtime' });
    await userEvent.type(within(dialog).getByLabelText(C.dialog.number('hours')), '3');
    await userEvent.click(within(dialog).getByRole('button', { name: C.dialog.confirm }));
    expect(record).toHaveBeenCalledOnce();
    expect(await screen.findByText(PANEL_COPY.done.fact)).toBeInTheDocument();
    expect(
      within(await card(/^DORA/)).getByText(C.verdict.met('Major ICT-related incident')),
    ).toBeInTheDocument();
  });

  it('reads "150,000" as one hundred and fifty thousand, never 150', async () => {
    const record = vi.fn((payload: unknown) => {
      expect(payload).toMatchObject({ entry: { kind: 'value', value: 150_000 } });
      return { ok: true as const, data: CLASSIFY.major };
    });
    await openClassify(CLASSIFY.demo, { 'v1.facts.record': record });
    const facts = await screen.findByRole('region', { name: C.facts });
    await userEvent.click(
      within(facts).getByRole('button', { name: C.editFact('Clients affected') }),
    );
    const dialog = await screen.findByRole('form', { name: 'Clients affected' });
    const field = within(dialog).getByLabelText(C.dialog.number('count'));
    await userEvent.clear(field);
    await userEvent.type(field, '150,000');
    expect(within(dialog).getByText('150,000')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: C.dialog.confirm }));
    expect(record).toHaveBeenCalledOnce();
  });

  it('marks a fact unknown, overriding what Clockwork derived', async () => {
    const record = vi.fn((payload: unknown) => {
      expect(payload).toMatchObject({ entry: { kind: 'unknown' } });
      return { ok: true as const, data: CLASSIFY.demo };
    });
    await openClassify(CLASSIFY.demo, { 'v1.facts.record': record });
    const facts = await screen.findByRole('region', { name: C.facts });
    await userEvent.click(
      within(facts).getAllByRole('button', { name: C.editFact('EU Member States affected') })[0]!,
    );
    const dialog = await screen.findByRole('form', { name: 'EU Member States affected' });
    await userEvent.click(within(dialog).getByRole('radio', { name: C.dialog.unknown }));
    await userEvent.click(within(dialog).getByRole('button', { name: C.dialog.confirm }));
    expect(record).toHaveBeenCalledOnce();
  });

  it('records the decision the checklist suggests, bound to the facts, saying which clocks start', async () => {
    const decide = vi.fn((payload: unknown) => {
      expect(payload).toMatchObject({
        regimeId: 'eu-dora',
        outcome: 'major',
        entityIds: ['northwind-payments'],
        factsHash: CLASSIFY.major.factsHash,
      });
      return { ok: true as const, data: BOARDS.decided };
    });
    await openClassify(CLASSIFY.major, { 'v1.decisions.record': decide });
    const dora = await card(/^DORA/);
    await userEvent.click(within(dora).getByRole('button', { name: C.recordDecision }));
    const dialog = await screen.findByRole('form', { name: PANEL_COPY.dialog.decision.title });
    expect(within(dialog).getByRole('radio', { name: 'Major ICT-related incident' })).toBeChecked();
    expect(
      within(dialog).getByText(/Initial notification to Central Bank of Ireland/),
    ).toBeInTheDocument();
    await userEvent.type(
      within(dialog).getByLabelText(PANEL_COPY.dialog.decision.rationale),
      'Critical card authorisation down over 2 h in five member states',
    );
    await userEvent.click(
      within(dialog).getByRole('button', { name: PANEL_COPY.dialog.decision.confirm }),
    );
    expect(decide).toHaveBeenCalledOnce();
  });

  it('shows a recorded decision on its card', async () => {
    await openClassify(CLASSIFY.decided);
    const dora = await card(/^DORA/);
    expect(within(dora).getByText(/^Decided: Major ICT-related incident/)).toBeInTheDocument();
  });

  it('offers no edits or decisions to someone who may not make them', async () => {
    await openClassify(CLASSIFY.readOnly);
    await card(/^DORA/);
    expect(screen.queryByRole('button', { name: C.recordDecision })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Edit / })).toBeNull();
  });

  it('shows each GDPR assessment once when it reads the same for every entity', async () => {
    await openClassify(CLASSIFY.demo);
    const gdpr = await card(/^GDPR/);
    expect(
      within(gdpr).getByText(
        C.forEntities('Northwind Payments Ltd, Northwind Digital Services Ltd'),
      ),
    ).toBeInTheDocument();
  });

  it('keeps unknown facts behind a toggle, since the cards ask for the ones that matter', async () => {
    await openClassify(CLASSIFY.major);
    const facts = await screen.findByRole('region', { name: C.facts });
    const before = within(facts).getAllByRole('listitem').length;
    await userEvent.click(within(facts).getByRole('button', { name: /^Show \d+ more facts$/ }));
    expect(within(facts).getAllByRole('listitem').length).toBeGreaterThan(before);
  });
});

describe('issue panel: recurring incidents in the Classify tab (ADR-54)', () => {
  const R = C.recurring;
  const recurring = (data: (typeof RECURRING)[keyof typeof RECURRING]) => ({
    'v1.classify.recurring': () => ({ ok: true as const, data }),
  });

  it('asks for the apparent root cause before it can compare incidents', async () => {
    await openClassify(CLASSIFY.demo, recurring(RECURRING.noRootCause));
    const section = await card(/^Recurring incidents \(DORA\)$/);
    expect(within(section).getByText(R.noRootCause)).toBeInTheDocument();
    expect(
      within(section).getByText(
        /together meet the criteria for: Major ICT-related incident\. Check monthly\.$/,
      ),
    ).toBeInTheDocument();
    expect(within(section).getByRole('link', { name: /Art\. 8\(2\)/ })).toHaveAttribute(
      'href',
      'https://eur-lex.europa.eu/eli/reg_del/2024/1772/oj',
    );
  });

  it('records the root cause as a fact, in the person’s own words', async () => {
    const record = vi.fn((payload: unknown) => {
      expect(payload).toMatchObject({
        path: 'incident.apparentRootCause',
        entityId: null,
        entry: { kind: 'value', value: 'PRB-12 card switch failover' },
      } satisfies Partial<InputOf<'v1.facts.record'>>);
      return { ok: true as const, data: CLASSIFY.demo };
    });
    await openClassify(CLASSIFY.demo, {
      ...recurring(RECURRING.noRootCause),
      'v1.facts.record': record,
    });
    const section = await card(/^Recurring incidents \(DORA\)$/);
    await userEvent.click(within(section).getByRole('button', { name: R.recordRootCause }));
    const dialog = await screen.findByRole('form', { name: 'Apparent root cause' });
    await userEvent.type(
      within(dialog).getByLabelText(C.dialog.freeText),
      '  PRB-12 card switch failover ',
    );
    await userEvent.click(within(dialog).getByRole('button', { name: C.dialog.confirm }));
    expect(record).toHaveBeenCalledOnce();
  });

  it('shows the incidents counted together and the verdict as an assessment, never a decision', async () => {
    await openClassify(CLASSIFY.demo, recurring(RECURRING.assessed));
    const section = await card(/^Recurring incidents \(DORA\)$/);
    expect(
      within(section).getByText(R.rootCause('PRB-12 card switch failover')),
    ).toBeInTheDocument();
    expect(
      within(section).getByText(R.together.met(2, 'Major ICT-related incident')),
    ).toBeInTheDocument();
    expect(within(section).getByText(/^INC-301, aware 2026-09-02/)).toBeInTheDocument();
    expect(within(section).getByText(/^INC-412, aware .* \(this incident\)$/)).toBeInTheDocument();
    expect(within(section).getByText(R.note)).toBeInTheDocument();
    await userEvent.click(within(section).getByRole('button', { name: R.showFacts }));
    expect(
      within(section).getByText('Share of clients of the service affected: 11 %'),
    ).toBeInTheDocument();
  });

  it('says when no other incident shares the root cause', async () => {
    await openClassify(CLASSIFY.demo, recurring(RECURRING.tooFew));
    const section = await card(/^Recurring incidents \(DORA\)$/);
    expect(
      within(section).getByText(/^No other incident with this root cause/),
    ).toBeInTheDocument();
  });

  it('keeps the checklist when the search fails, and says recurring incidents are not assessed', async () => {
    await openClassify(CLASSIFY.demo, {
      'v1.classify.recurring': () => ({
        ok: false as const,
        error: {
          code: 'NOT_FOUND',
          message: 'Jira did not answer.',
          retryable: false,
          requestId: 'r',
        },
      }),
    });
    expect(await screen.findByText(R.failedTitle)).toBeInTheDocument();
    expect(await card(/^DORA/)).toBeInTheDocument();
  });

  it('searches nothing where no regime counts recurring incidents', async () => {
    const asked = vi.fn(() => ({ ok: true as const, data: RECURRING.noRootCause }));
    await openClassify(CLASSIFY.international, { 'v1.classify.recurring': asked });
    expect(await screen.findAllByRole('article')).not.toHaveLength(0);
    expect(asked).not.toHaveBeenCalled();
  });

  it('offers no root cause entry to someone who may not enter facts', async () => {
    await openClassify(CLASSIFY.readOnly, recurring(RECURRING.noRootCause));
    const section = await card(/^Recurring incidents \(DORA\)$/);
    expect(within(section).queryByRole('button')).not.toBeInTheDocument();
  });
});
