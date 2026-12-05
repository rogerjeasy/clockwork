import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { DrillsView } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import type { RecordChange } from '../../domain/evidence/changes';
import { CALLER, COMPLIANCE, drillWorld, startInput } from '../../testing/drillWorld';

// The Drills pages the pages' UI tests and the preview render, produced by the
// real service and engine. Regenerate with UPDATE_UI_FIXTURES=1 after an
// intentional change.

const FILE = fileURLToPath(
  new URL('../../../packages/ui-shared/src/testing/fixtures/drills.json', import.meta.url),
);

/** One drill ended 40 real minutes in, after a DORA decision and a filing; one running. */
async function exercised(): Promise<{ view: DrillsView; started: unknown }> {
  const world = drillWorld();
  await world.service.start({ ...startInput, entityId: 'northwind-payments' }, CALLER);
  const { id } = world.creator.issue('INC-900');
  // Classified major 2 virtual hours in; the initial notification filed 3 hours later.
  const changes: readonly RecordChange[] = [
    {
      kind: 'decision' as const,
      decision: {
        id: 'decision-1',
        regimeId: 'eu-dora',
        entityIds: ['northwind-payments'],
        kind: 'classification' as const,
        outcome: 'major',
        decidedAt: '2026-11-14T03:00:00.000Z',
        decidedBy: 'acc-maya',
      },
      rationale: 'Drill: payments down across the EU.',
    },
    {
      kind: 'submission' as const,
      submission: {
        id: 'submission-1',
        obligationKey: 'northwind-payments:eu-dora:initial',
        submittedAt: '2026-11-14T06:00:00.000Z',
        recordedAt: '2026-11-14T06:00:00.000Z',
        recordedBy: 'acc-maya',
        channel: 'portal' as const,
        reference: 'DRILL-1',
      },
    },
  ];
  for (const [n, change] of changes.entries()) {
    await world.incidents.append({
      issueId: id,
      issueKey: 'INC-900',
      expectedHead: (await world.incidents.load(id)).head,
      idempotencyKey: `fixture-${String(n)}`,
      requestHash: 'r',
      change,
      actor: 'acc-maya',
      at: '2026-11-14T03:00:00.000Z',
    });
  }
  // 38 virtual hours in: past half of GDPR's 72 hours, so the beat chases it.
  world.clock.set('2026-11-14T01:38:00.000Z');
  await world.beat.beat({ drillId: 'drill-1', beat: 1 });
  world.clock.set('2026-11-14T01:40:00.000Z');
  await world.service.end(
    { drillId: 'drill-1', idempotencyKey: startInput.idempotencyKey },
    CALLER,
  );
  world.clock.set('2026-11-14T01:45:00.000Z');
  const started = await world.service.start(
    {
      scenario: 'ransomware-hospital',
      projectKey: 'INC',
      compression: 240,
      idempotencyKey: '7a0e3a8e-2f6b-4f61-9d1e-444444444444',
    },
    CALLER,
  );
  world.clock.set('2026-11-14T01:50:00.000Z');
  return { view: await world.service.view(CALLER), started };
}

async function generate() {
  const { view, started } = await exercised();
  const empty = drillWorld();
  const responder = drillWorld({ ...COMPLIANCE, roles: [] });
  return {
    list: view,
    empty: await empty.service.view(CALLER),
    noAccess: await responder.service.view(CALLER),
    noProfile: await drillWorld(COMPLIANCE, { profile: null }).service.view(CALLER),
    started,
  };
}

describe('UI drills fixtures', () => {
  it('match what the service produces', async () => {
    const generated = `${JSON.stringify(await generate(), null, 2)}\n`;
    if (process.env['UPDATE_UI_FIXTURES'] === '1') writeFileSync(FILE, generated);
    expect(readFileSync(FILE, 'utf8')).toBe(generated);
  });
});
