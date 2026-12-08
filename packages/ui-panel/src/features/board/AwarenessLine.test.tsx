import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AwarenessView } from '@clockwork/shared';
import { awarenessFor, BOARDS, FRESH_SITE_SOURCES } from '@clockwork/ui-shared/testing';
import { describe, expect, it } from 'vitest';
import { AWARENESS_COPY } from '../../copy';
import { showPanel } from '../../testing/showPanel';

const A = AWARENESS_COPY.line;
const D = AWARENESS_COPY.dialog;

function show(sources: AwarenessView['sources']) {
  const view = { ...awarenessFor(BOARDS.fresh, 'consistent'), sources };
  showPanel(BOARDS.fresh, { 'v1.awareness.get': () => ({ ok: true, data: view }) });
}

const region = () => screen.findByRole('region', { name: A.region });

// On a judge's fresh site, JSM alerts and the Teamwork Graph usually have
// nothing to give: that is the site, not a fault, and the line says so calmly.
describe('the awareness line on a fresh site (F13)', () => {
  it('names what it checked and what this site does not have, without calling it a failure', async () => {
    show(FRESH_SITE_SOURCES);
    const line = await region();
    expect(within(line).getByText(new RegExp(`${A.consistent}$`))).toBeVisible();
    expect(
      within(line).getByText(
        `${A.checked('description, comments, linked work, Confluence')} ${A.notOnSite('JSM alerts, Teamwork Graph')}`,
      ),
    ).toBeVisible();
    expect(within(line).queryByText(/could not/i)).toBeNull();
  });

  it('calls out a source that failed, and only that one', async () => {
    show(
      FRESH_SITE_SOURCES.map((source) =>
        source.source === 'confluence'
          ? {
              source: 'confluence',
              status: 'unavailable',
              reason: 'The source took too long to answer.',
              cause: 'failed',
            }
          : source,
      ),
    );
    const line = await region();
    expect(
      within(line).getByText(new RegExp(`${A.consistent} · ${A.unread('Confluence')}$`)),
    ).toBeVisible();
    expect(
      within(line).getByText(
        `${A.checked('description, comments, linked work')} ${A.notOnSite('JSM alerts, Teamwork Graph')}`,
      ),
    ).toBeVisible();
  });

  it('reads a source with no cause, from an older answer, as failed', async () => {
    show([
      { source: 'incident', status: 'ok' },
      { source: 'comment', status: 'ok' },
      { source: 'alert', status: 'unavailable', reason: 'The source did not answer.' },
    ]);
    const line = await region();
    expect(within(line).getByText(new RegExp(A.unread('JSM alerts')))).toBeVisible();
    expect(within(line).getByText(A.checked('description, comments'))).toBeVisible();
  });

  it('splits the review’s unread sources the same way', async () => {
    show(
      FRESH_SITE_SOURCES.map((source) =>
        source.source === 'confluence'
          ? {
              source: 'confluence',
              status: 'unavailable',
              reason: 'The source took too long to answer.',
              cause: 'failed',
            }
          : source,
      ),
    );
    await userEvent.click(await screen.findByRole('button', { name: A.details }));
    // The review opens in its Forge modal, rendered here as a second copy of the app.
    await screen.findByText(D.intro);
    expect(
      screen.getByText(
        `${D.notOnSite}: JSM alerts (Not connected on this site.); Pull requests (You cannot read this source, or Clockwork was not granted access to it.); Deployments (You cannot read this source, or Clockwork was not granted access to it.)`,
      ),
    ).toBeVisible();
    expect(
      screen.getByText(`${D.failed}: Confluence (The source took too long to answer.)`),
    ).toBeVisible();
  });
});
