import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { OutputOf } from '@clockwork/shared';
import {
  createFakePlatform,
  renderWithPlatform,
  SETTINGS,
  type FakeHandlers,
} from '@clockwork/ui-shared/testing';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { SETTINGS_COPY } from '../../copy';

const C = SETTINGS_COPY.profile;
const ok = <T,>(data: T) => ({ ok: true as const, data });

function open(view: OutputOf<'v2.profile.get'>, handlers: FakeHandlers = {}) {
  const platform = createFakePlatform({
    route: 'profile',
    handlers: { 'v2.profile.get': () => ok(view), ...handlers },
  });
  renderWithPlatform(<App />, platform, { moduleType: 'jira:globalPage', timezone: 'UTC' });
}

/** Picks an option in an Atlaskit select by typing part of it. */
async function choose(label: string, text: string) {
  const input = screen.getByLabelText(label);
  await userEvent.click(input);
  await userEvent.type(input, text);
  await userEvent.keyboard('{Enter}');
}

describe('the Entity profile page (F1.1)', () => {
  it('shows each entity, what applies to it and whom it reports to', async () => {
    open(SETTINGS.profile.demo);
    const payments = await screen.findByRole('article', { name: 'Northwind Payments Ltd' });
    expect(within(payments).getByText('Ireland')).toBeVisible();
    expect(
      within(payments).getByText('Payment institution, GDPR controller, FCA-regulated firm'),
    ).toBeVisible();
    expect(
      within(payments).getByText('DORA, GDPR and UK GDPR; FCA/PRA from 2027-03-18'),
    ).toBeVisible();
    expect(within(payments).getByText('DORA: Central Bank of Ireland (CBI)')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Northwind group (demo)' })).toBeVisible();
    expect(screen.getByText(C.neverChanged)).toBeVisible();
  });

  it('flags a regulator still to name', async () => {
    open(SETTINGS.profile.incomplete);
    const cloud = await screen.findByRole('article', { name: 'Northwind Cloud Ltd' });
    expect(within(cloud).getByText(C.card.missingRegulator('NIS2'))).toBeVisible();
  });

  it('lets responders read it, but not change it', async () => {
    open(SETTINGS.profile.readOnly);
    expect(await screen.findByText(C.readOnly)).toBeVisible();
    expect(screen.queryByRole('button', { name: C.add })).toBeNull();
    expect(
      screen.queryByRole('button', { name: C.editLabel('Northwind Payments Ltd') }),
    ).toBeNull();
  });

  it('says who can set it up when there is none', async () => {
    open(SETTINGS.profile.noneReadOnly);
    expect(await screen.findByText(C.noEntitiesReadOnly)).toBeVisible();
  });

  it('sets up a first profile: the entity, then a review, then the save', async () => {
    const review = vi.fn(() => ok(SETTINGS.review.first));
    const save = vi.fn(() => ok(SETTINGS.profile.saved));
    open(SETTINGS.profile.none, { 'v2.profile.review': review, 'v2.profile.save': save });
    await userEvent.click(await screen.findByRole('button', { name: C.add }));
    await userEvent.click(await screen.findByRole('button', { name: C.form.review }));
    // Nothing is reviewed until the required fields are filled.
    expect(screen.getAllByText(C.form.required).length).toBeGreaterThanOrEqual(4);
    expect(review).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText(C.groupName), 'Contoso group');
    await userEvent.type(screen.getByLabelText(C.form.name), 'Contoso Payments Ltd');
    await choose(C.form.country, 'Irel');
    await choose(C.form.calendar, 'Irish');
    await userEvent.click(screen.getByRole('button', { name: C.form.review }));
    expect(await screen.findByText(C.review.firstProfile)).toBeVisible();
    expect(review).toHaveBeenCalledWith(
      expect.objectContaining({
        expectedVersion: 0,
        profile: expect.objectContaining({
          name: 'Contoso group',
          entities: [
            expect.objectContaining({
              id: 'contoso-payments-ltd',
              name: 'Contoso Payments Ltd',
              country: 'IE',
              zone: 'UTC',
              calendar: 'ie-public',
            }),
          ],
        }) as unknown,
      }),
    );
    await userEvent.click(screen.getByRole('button', { name: C.review.save }));
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ reason: null, expectedVersion: 0 }),
    );
    expect(await screen.findByText(C.saved)).toBeVisible();
  });

  it('keeps a first profile’s name when going back from the review', async () => {
    open(SETTINGS.profile.none, { 'v2.profile.review': () => ok(SETTINGS.review.first) });
    await userEvent.click(await screen.findByRole('button', { name: C.add }));
    await userEvent.type(await screen.findByLabelText(C.groupName), 'Contoso group');
    await userEvent.type(screen.getByLabelText(C.form.name), 'Contoso Payments Ltd');
    await choose(C.form.country, 'Irel');
    await choose(C.form.calendar, 'Irish');
    await userEvent.click(screen.getByRole('button', { name: C.form.review }));
    await userEvent.click(await screen.findByRole('button', { name: C.review.back }));
    expect(await screen.findByLabelText(C.groupName)).toHaveValue('Contoso group');
  });

  it('asks why when the save finds a reason is needed that the review did not', async () => {
    let calls = 0;
    const refused = {
      ok: false as const,
      error: {
        code: 'VALIDATION' as const,
        message:
          'This change removes obligations that already have a decision, draft or submission. Say why, then save.',
        retryable: false,
        requestId: 'r',
      },
    };
    const save = vi.fn(() => ((calls += 1) === 1 ? refused : ok(SETTINGS.profile.saved)));
    open(SETTINGS.profile.demo, {
      'v2.profile.review': () => ok(SETTINGS.review.first),
      'v2.profile.save': save,
    });
    await userEvent.click(await screen.findByRole('button', { name: C.rename }));
    const name = await screen.findByLabelText(C.groupName);
    await userEvent.clear(name);
    await userEvent.type(name, 'Northwind');
    await userEvent.click(screen.getByRole('button', { name: C.form.review }));
    await userEvent.click(await screen.findByRole('button', { name: C.review.save }));
    expect(await screen.findByText(/Say why, then save/)).toBeVisible();
    await userEvent.type(screen.getByLabelText(C.review.reason), 'Group renamed');
    await userEvent.click(screen.getByRole('button', { name: C.review.save }));
    expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ reason: 'Group renamed' }));
  });

  it('asks why before removing obligations that already have a record', async () => {
    const save = vi.fn(() => ok(SETTINGS.profile.saved));
    open(SETTINGS.profile.demo, {
      'v2.profile.review': () => ok(SETTINGS.review.removesRecorded),
      'v2.profile.save': save,
    });
    await userEvent.click(
      await screen.findByRole('button', { name: C.editLabel('Northwind Payments Ltd') }),
    );
    // A chosen tag is removed by choosing it again.
    await choose(C.form.sector, 'GDPR');
    await userEvent.click(screen.getByRole('button', { name: C.form.review }));
    const effects = await screen.findByRole('table', { name: C.review.effects });
    expect(within(effects).getAllByText(C.review.effect.removedRecorded)).toHaveLength(2);
    expect(screen.getByText('Northwind Payments Ltd: sector')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: C.review.save }));
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByText(C.review.reasonHelp)).toBeVisible();
    await userEvent.type(screen.getByLabelText(C.review.reason), 'Payments holds no personal data');
    await userEvent.click(screen.getByRole('button', { name: C.review.save }));
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        reason: 'Payments holds no personal data',
        profile: expect.objectContaining({
          entities: expect.arrayContaining([
            expect.objectContaining({
              id: 'northwind-payments',
              sectorTags: ['payment_institution', 'uk_fca_regulated'],
            }),
          ]) as unknown,
        }) as unknown,
      }),
    );
  });

  it('goes back to the form with the regulators the review found missing', async () => {
    open(SETTINGS.profile.demo, { 'v2.profile.review': () => ok(SETTINGS.review.addsEntity) });
    await userEvent.click(await screen.findByRole('button', { name: C.add }));
    await userEvent.type(await screen.findByLabelText(C.form.name), 'Northwind Cloud Ltd');
    await choose(C.form.country, 'Irel');
    await choose(C.form.calendar, 'Irish');
    await userEvent.click(screen.getByRole('button', { name: C.form.review }));
    expect(await screen.findByText(C.review.missing('NIS2'))).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: C.review.back }));
    expect(screen.getByLabelText(C.form.name)).toHaveValue('Northwind Cloud Ltd');
    await userEvent.click(screen.getByRole('button', { name: C.form.addRegulator }));
    expect(screen.getByLabelText(C.form.regulatorName)).toBeVisible();
  });

  it('refuses to remove an entity others name as their group parent', async () => {
    const review = vi.fn(() => ok(SETTINGS.review.first));
    open(SETTINGS.profile.demo, { 'v2.profile.review': review });
    await userEvent.click(
      await screen.findByRole('button', { name: C.editLabel('Northwind Holdings Inc.') }),
    );
    await userEvent.click(await screen.findByRole('button', { name: C.form.remove }));
    expect(
      screen.getByText(
        C.form.parentOfOthers('Northwind Payments Ltd, Northwind Digital Services Ltd'),
      ),
    ).toBeVisible();
    expect(review).not.toHaveBeenCalled();
  });

  it('shows the LEI, currency and contacts to editors, and the contacts to nobody else', async () => {
    open(SETTINGS.profile.demo);
    const payments = await screen.findByRole('article', { name: 'Northwind Payments Ltd' });
    expect(within(payments).getByText('DEMO00NORTHWINDPAY44')).toBeVisible();
    expect(within(payments).getByText('EUR')).toBeVisible();
    expect(
      within(payments).getByText(
        C.card.contactLine('Aoife Byrne', 'aoife.byrne@northwind.example.com', '+44 20 7946 0101'),
      ),
    ).toBeVisible();
  });

  it('never receives the contacts as a reader, and shows the business identifiers', async () => {
    open(SETTINGS.profile.readOnly);
    const payments = await screen.findByRole('article', { name: 'Northwind Payments Ltd' });
    expect(within(payments).getByText('DEMO00NORTHWINDPAY44')).toBeVisible();
    expect(within(payments).queryByText(C.card.contact.primary)).toBeNull();
  });

  it('checks the LEI and the contacts before review, and sends them tidied', async () => {
    // Each keystroke re-renders the whole form: whole values are pasted, as a
    // person often does, so the test stays fast in a loaded parallel run.
    const user = userEvent.setup();
    const replace = async (field: HTMLElement, value: string) => {
      await user.clear(field);
      await user.paste(value);
    };
    const review = vi.fn(() => ok(SETTINGS.review.first));
    open(SETTINGS.profile.demo, { 'v2.profile.review': review });
    await user.click(
      await screen.findByRole('button', { name: C.editLabel('Northwind Payments Ltd') }),
    );
    const lei = await screen.findByLabelText(C.form.lei);
    await replace(lei, '529900t8bm49aursdo56');
    const email = screen.getAllByLabelText(C.form.contactField.email)[0]!;
    await replace(email, 'aoife');
    await user.click(screen.getByRole('button', { name: C.form.review }));
    expect(screen.getByText(C.form.leiInvalid)).toBeVisible();
    expect(screen.getByText(C.form.contactInvalid.email)).toBeVisible();
    expect(review).not.toHaveBeenCalled();

    await replace(lei, '529900t8bm49aursdo55');
    await replace(email, 'aoife@example.com');
    await user.click(screen.getByRole('button', { name: C.form.review }));
    expect(review).toHaveBeenCalledWith(
      expect.objectContaining({
        profile: expect.objectContaining({
          entities: expect.arrayContaining([
            expect.objectContaining({
              lei: '529900T8BM49AURSDO55',
              contacts: expect.objectContaining({
                primary: expect.objectContaining({ email: 'aoife@example.com' }) as unknown,
              }) as unknown,
            }),
          ]) as unknown,
        }) as unknown,
      }),
    );
  });

  it('renames the profile through the same review', async () => {
    const review = vi.fn(() => ok(SETTINGS.review.first));
    open(SETTINGS.profile.demo, { 'v2.profile.review': review });
    await userEvent.click(await screen.findByRole('button', { name: C.rename }));
    const name = await screen.findByLabelText(C.groupName);
    await userEvent.clear(name);
    await userEvent.type(name, 'Northwind');
    await userEvent.click(screen.getByRole('button', { name: C.form.review }));
    expect(review).toHaveBeenCalledWith(
      expect.objectContaining({
        profile: expect.objectContaining({ name: 'Northwind' }) as unknown,
      }),
    );
  });

  it('shows who changed it, when, and what changed', async () => {
    open(SETTINGS.profile.saved, { 'v2.profile.history': () => ok(SETTINGS.history) });
    expect(
      await screen.findByText(/^Last changed by Ana Ferreira, 2026-11-14 04:50/),
    ).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: C.history }));
    expect(await screen.findByText(C.historyList.version(1))).toBeVisible();
    expect(screen.getByText(C.review.named('Northwind group'))).toBeVisible();
    expect(screen.getByText(C.historyList.legacy)).toBeVisible();
  });
});
