import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AutomationListeners, PlatformContext } from '@clockwork/ui-shared';
import { createFakePlatform, renderWithPlatform } from '@clockwork/ui-shared/testing';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { SETTINGS_COPY } from '../../copy';

const C = SETTINGS_COPY.setup.automationConfig;

function open(automation: PlatformContext['automation'] = { inputs: {} }) {
  const submitted = vi.fn();
  let editor: AutomationListeners | undefined;
  renderWithPlatform(
    <App />,
    createFakePlatform({
      onSubmitConfig: submitted,
      onWatchAutomation: (listeners) => {
        editor = listeners;
      },
    }),
    { moduleType: 'action', timezone: 'UTC', automation },
  );
  const rule = () => {
    if (editor === undefined) throw new Error('The form is not listening to the rule editor');
    return editor;
  };
  return { submitted, rule };
}

const field = () => screen.findByRole('textbox', { name: C.incident });

describe('the Automation action’s config form (ADR-46)', () => {
  it('explains the step and offers the work item that started the rule', async () => {
    const { submitted } = open();
    expect(await screen.findByRole('heading', { name: C.title })).toBeVisible();
    expect(screen.getByText(C.intro)).toBeVisible();
    expect(screen.getByText(C.actor)).toBeVisible();
    expect(await field()).toHaveValue(C.incidentDefault);
    // Saved at once, so a rule saved without a touch still names its incident.
    expect(submitted).toHaveBeenLastCalledWith({ incidentKey: C.incidentDefault });
  });

  it('keeps what the rule saved, and saves each change', async () => {
    const { submitted } = open({ inputs: { incidentKey: 'INC-412' } });
    const input = await field();
    expect(input).toHaveValue('INC-412');
    await userEvent.clear(input);
    await userEvent.type(input, 'INC-7');
    expect(submitted).toHaveBeenLastCalledWith({ incidentKey: 'INC-7' });
  });

  it('submits when the rule editor saves the step, and asks for an incident when there is none', async () => {
    const { submitted, rule } = open();
    const input = await field();
    await userEvent.clear(input);
    expect(screen.getByText(C.incidentMissing)).toBeVisible();
    submitted.mockClear();
    act(() => {
      rule().onSubmit();
    });
    expect(submitted).toHaveBeenCalledWith({});
  });
});
