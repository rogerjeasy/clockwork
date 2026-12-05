import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { OutputOf } from '@clockwork/shared';
import {
  createFakePlatform,
  renderWithPlatform,
  SETTINGS,
  type FakeHandlers,
} from '@clockwork/ui-shared/testing';
import { COPY } from '@clockwork/ui-shared';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { REGIMES_COPY } from '../../copy';

const C = REGIMES_COPY;
const ok = <T,>(data: T) => ({ ok: true as const, data });
const DETAILS = {
  'eu-dora': SETTINGS.regimes.dora,
  'eu-gdpr': SETTINGS.regimes.gdpr,
  'us-sec-8k': SETTINGS.regimes.sec,
  'uk-fca-pra': SETTINGS.regimes.fca,
  'us-nydfs-500': SETTINGS.regimes.nydfs,
  'us-nydfs-500-17c': SETTINGS.regimes.nydfsPayment,
  'us-hipaa': SETTINGS.regimes.hipaa,
  'us-circia': SETTINGS.regimes.circia,
} as Record<string, OutputOf<'v1.regimes.get'>>;

function open(
  list: OutputOf<'v1.regimes.list'> = SETTINGS.regimes.list,
  handlers: FakeHandlers = {},
) {
  const get = vi.fn((payload: unknown) => {
    const { id } = payload as { id: string };
    return ok(DETAILS[id] ?? SETTINGS.regimes.dora);
  });
  const platform = createFakePlatform({
    route: 'regimes',
    handlers: { 'v1.regimes.list': () => ok(list), 'v1.regimes.get': get, ...handlers },
  });
  renderWithPlatform(<App />, platform, { moduleType: 'jira:globalPage', timezone: 'UTC' });
  return { get };
}

const view = async (shortName: string) => {
  const table = await screen.findByRole('table', { name: C.title });
  await userEvent.click(within(table).getByRole('button', { name: C.openLabel(shortName) }));
};

describe('the Regime Library (F1.3)', () => {
  it('lists every regime with what it does for the site’s entities', async () => {
    open();
    const table = await screen.findByRole('table', { name: C.title });
    expect(within(table).getByText('Applies to Northwind Payments Ltd')).toBeVisible();
    expect(within(table).getByText('From 2027-03-18 for Northwind Payments Ltd')).toBeVisible();
    expect(within(table).getAllByText(C.since('2025-01-17')).length).toBeGreaterThan(0);
    expect(screen.getByText(C.readOnly)).toBeVisible();
  });

  it('says nothing applies yet without an entity profile', async () => {
    open(SETTINGS.regimes.none);
    const table = await screen.findByRole('table', { name: C.title });
    expect(within(table).getAllByText(C.here.noProfile)).toHaveLength(
      SETTINGS.regimes.none.regimes.length,
    );
  });

  it('shows one regime in plain words, with its sources, and goes back', async () => {
    const { get } = open();
    await view('DORA');
    expect(
      await screen.findByRole('heading', { name: SETTINGS.regimes.dora.regime.name }),
    ).toBeVisible();
    expect(get).toHaveBeenCalledWith(expect.objectContaining({ id: 'eu-dora' }));
    expect(screen.getByText('Jurisdiction is any of: European Union')).toBeVisible();
    expect(screen.getByText(/^4 hours from the decision/)).toBeVisible();
    expect(screen.getByText(C.clock.backstop)).toBeVisible();
    expect(screen.getByText(C.escalation(['50%', '75%', '90%']))).toBeVisible();
    expect(screen.getAllByRole('link', { name: /2022\/2554/ }).length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('button', { name: C.back }));
    expect(await screen.findByRole('table', { name: C.title })).toBeVisible();
    // Focus returns to the button that opened the regime, not to the page.
    expect(document.activeElement).toHaveAccessibleName(C.openLabel('DORA'));
  });

  it('shows the rule document on request', async () => {
    open();
    await view('GDPR');
    await userEvent.click(await screen.findByRole('button', { name: C.showJson }));
    expect(screen.getByText(/"id": "eu-gdpr"/)).toBeVisible();
    expect(screen.getByRole('button', { name: C.hideJson })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('says when a regime models no notice yet', async () => {
    open();
    await view('FCA/PRA');
    expect(await screen.findByText(C.noNotices)).toBeVisible();
  });

  it('reads business days and a time of day', async () => {
    open();
    await view('SEC');
    expect(
      await screen.findByText(
        /^4 business days \(US federal holidays\) from the decision, due at 17:30 in the regulator’s time zone/,
      ),
    ).toBeVisible();
  });

  describe('the US regimes (ADR-41)', () => {
    it('lists CIRCIA as awaiting its final rule, with no start date', async () => {
      open(SETTINGS.regimes.us);
      const table = await screen.findByRole('table', { name: C.title });
      expect(within(table).getByText(COPY.regime.pending)).toBeVisible();
      expect(within(table).getByText(C.here.pending(['Northwind Holdings Inc.']))).toBeVisible();
    });

    it('says what CIRCIA awaits, with its source', async () => {
      open(SETTINGS.regimes.us);
      await view('CIRCIA');
      expect(await screen.findByText(/Awaiting CISA's final rule/)).toBeVisible();
      expect(screen.getByText(C.noNotices)).toBeVisible();
    });

    it('asks when the extortion payment was made and counts from it', async () => {
      open(SETTINGS.regimes.us);
      await view('NYDFS ransom');
      expect(await screen.findByText(C.event('When was the payment made?'))).toBeVisible();
      expect(screen.getByText(/^24 hours from when it happened, as recorded/)).toBeVisible();
    });

    it('scopes HIPAA notices by role and counts the annual log from the year end', async () => {
      open(SETTINGS.regimes.us);
      await view('HIPAA');
      expect(
        await screen.findByText(
          'Only for an entity where: Sector is any of: HIPAA business associate',
        ),
      ).toBeVisible();
      expect(
        screen.getByText(/^60 calendar days after the end of the calendar year of discovery/),
      ).toBeVisible();
    });
  });
});
