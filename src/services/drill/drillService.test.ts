import { describe, expect, it } from 'vitest';
import { NotFoundError, PermissionError, ValidationError } from '../../platform/errors';
import { CALLER, COMPLIANCE, drillWorld, START, startInput } from '../../testing/drillWorld';

describe('drillService.start (F10)', () => {
  it('creates a DRILL incident, records how its time runs and what is known, and starts its beat', async () => {
    const world = drillWorld();
    const summary = await world.service.start(startInput, CALLER);
    const [created] = world.creator.created;
    expect(created).toMatchObject({
      projectKey: 'INC',
      issueTypeId: '10004',
      summary: 'DRILL · Card authorisation failures, EU',
      labels: ['clockwork-drill'],
    });
    expect(summary).toMatchObject({
      id: 'drill-1',
      issueKey: 'INC-900',
      status: 'running',
      entityIds: null,
      mark: {
        startedAt: START,
        compression: 60,
        stopsAt: '2026-11-14T02:30:00.000Z',
        ended: false,
      },
    });
    const kinds = world.incidents.applied.map((request) => request.change.kind);
    expect(kinds).toEqual(['drill_started', 'fact', 'fact', 'fact', 'fact', 'impact_services']);
    const loaded = await world.incidents.load(created?.id ?? '');
    expect(loaded.records.drill?.start).toMatchObject({
      scenario: 'dora-payments-outage',
      by: 'acc-maya',
    });
    expect(loaded.affected?.services.map((service) => service.id)).toEqual([
      'auth-gateway',
      'card-vault',
    ]);
    expect(world.queue.pushed).toEqual([{ drillId: 'drill-1', beat: 1, delaySeconds: 15 }]);
  });

  it('answers a repeat with the same drill, and refuses the key for another drill', async () => {
    const world = drillWorld();
    await world.service.start(startInput, CALLER);
    await expect(world.service.start(startInput, CALLER)).resolves.toMatchObject({ id: 'drill-1' });
    expect(world.creator.created).toHaveLength(1);
    expect(world.incidents.applied).toHaveLength(6);
    await expect(
      world.service.start({ ...startInput, compression: 240 }, CALLER),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('takes Rovo’s short form: the first project the caller may run a drill in, every entity, 60×', async () => {
    const world = drillWorld();
    const summary = await world.service.start({ scenario: 'sec-materiality' }, CALLER);
    expect(summary).toMatchObject({ projectKey: 'INC', mark: { compression: 60 } });
  });

  it('exercises one legal entity when asked', async () => {
    const world = drillWorld();
    const summary = await world.service.start(
      { ...startInput, entityId: 'northwind-payments', compression: 15 },
      CALLER,
    );
    expect(summary).toMatchObject({ entityIds: ['northwind-payments'], mark: { compression: 15 } });
  });

  it('refuses what it cannot run', async () => {
    const world = drillWorld();
    const refused = (input: Parameters<typeof world.service.start>[0]) =>
      expect(world.service.start(input, CALLER)).rejects;
    await refused({ ...startInput, scenario: 'nope' }).toBeInstanceOf(ValidationError);
    await refused({ ...startInput, compression: 61 }).toBeInstanceOf(ValidationError);
    await refused({ ...startInput, entityId: 'nope' }).toBeInstanceOf(ValidationError);
    await refused({ ...startInput, projectKey: 'NOPE' }).toBeInstanceOf(NotFoundError);
    await expect(
      drillWorld(COMPLIANCE, { profile: null }).service.start(startInput, CALLER),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(world.creator.created).toHaveLength(0);
  });

  it('lets only Compliance Owners and Jira admins start one', async () => {
    const responder = { ...COMPLIANCE, roles: [] };
    const world = drillWorld(responder);
    await expect(world.service.start(startInput, CALLER)).rejects.toBeInstanceOf(PermissionError);
    await expect(
      world.service.start({ scenario: 'sec-materiality' }, CALLER),
    ).rejects.toBeInstanceOf(PermissionError);
    await expect(
      drillWorld({ ...responder, jiraAdmin: true }).service.start(startInput, CALLER),
    ).resolves.toMatchObject({ status: 'running' });
  });
});

describe('drillService.view', () => {
  it('lists running drills first, with the scenarios, entities and projects to start one', async () => {
    const world = drillWorld();
    await world.service.start(startInput, CALLER);
    world.clock.set('2026-11-14T01:05:00.000Z');
    await world.service.start(
      { ...startInput, idempotencyKey: '7a0e3a8e-2f6b-4f61-9d1e-222222222222' },
      CALLER,
    );
    await world.service.end(
      { drillId: 'drill-2', idempotencyKey: startInput.idempotencyKey },
      CALLER,
    );
    const view = await world.service.view(CALLER);
    expect(view.drills.map((drill) => [drill.id, drill.status])).toEqual([
      ['drill-1', 'running'],
      ['drill-2', 'ended'],
    ]);
    expect(view).toMatchObject({ profile: 'ready', canRun: true, defaultCompression: 60 });
    expect(view.scenarios.map((s) => s.id)).toEqual([
      'dora-payments-outage',
      'ransomware-hospital',
      'sec-materiality',
    ]);
    expect(view.projects.map((p) => p.key)).toEqual(['INC', 'OPS']);
    expect(view.people).toEqual([{ accountId: 'acc-maya', displayName: 'Maya Chen' }]);
  });

  it('says when the caller cannot run a drill or the profile is missing', async () => {
    const view = await drillWorld({ ...COMPLIANCE, roles: [] }, { profile: null }).service.view(
      CALLER,
    );
    expect(view).toMatchObject({
      canRun: false,
      profile: 'missing',
      projects: [],
      entities: [],
      drills: [],
    });
  });
});

describe('drillService.end and exportReport', () => {
  it('ends a drill at its virtual time with its report, once', async () => {
    const world = drillWorld();
    await world.service.start(startInput, CALLER);
    world.clock.set('2026-11-14T01:30:00.000Z');
    const ended = await world.service.end(
      { drillId: 'drill-1', idempotencyKey: startInput.idempotencyKey },
      CALLER,
    );
    expect(ended).toMatchObject({
      status: 'ended',
      endReason: 'ended',
      endedAt: '2026-11-14T01:30:00.000Z',
      mark: { ended: true, stopsAt: '2026-11-14T01:30:00.000Z' },
    });
    // 30 real minutes at 60× is 30 virtual hours.
    expect(ended.report?.endedAt).toBe('2026-11-15T07:00:00.000Z');
    expect(ended.report?.obligations.length).toBeGreaterThan(0);
    const last = world.incidents.applied.at(-1);
    expect(last).toMatchObject({ change: { kind: 'drill_ended' }, at: '2026-11-15T07:00:00.000Z' });
    world.clock.set('2026-11-14T01:40:00.000Z');
    await expect(
      world.service.end({ drillId: 'drill-1', idempotencyKey: startInput.idempotencyKey }, CALLER),
    ).resolves.toMatchObject({ endedAt: '2026-11-14T01:30:00.000Z' });
    expect(world.incidents.applied.filter((r) => r.change.kind === 'drill_ended')).toHaveLength(1);
  });

  it('refuses to end a drill for someone who may not run one, or that the caller cannot open', async () => {
    const world = drillWorld();
    await world.service.start(startInput, CALLER);
    const responder = drillWorld({ ...COMPLIANCE, roles: [] });
    await expect(
      responder.service.end(
        { drillId: 'drill-1', idempotencyKey: startInput.idempotencyKey },
        CALLER,
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      world.service.end({ drillId: 'nope', idempotencyKey: startInput.idempotencyKey }, CALLER),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('exports the report as JSON or PDF once the drill has ended', async () => {
    const world = drillWorld();
    await world.service.start(startInput, CALLER);
    await expect(
      world.service.exportReport({ drillId: 'drill-1', format: 'json' }, CALLER),
    ).rejects.toBeInstanceOf(ValidationError);
    await world.service.end(
      { drillId: 'drill-1', idempotencyKey: startInput.idempotencyKey },
      CALLER,
    );
    const json = await world.service.exportReport({ drillId: 'drill-1', format: 'json' }, CALLER);
    expect(json).toMatchObject({
      filename: 'drill-report-INC-900.json',
      mediaType: 'application/json',
    });
    expect(JSON.parse(Buffer.from(json.base64, 'base64').toString())).toMatchObject({
      drill: true,
      issueKey: 'INC-900',
      endReason: 'ended',
    });
    const pdf = await world.service.exportReport({ drillId: 'drill-1', format: 'pdf' }, CALLER);
    expect(pdf).toMatchObject({
      filename: 'drill-report-INC-900.pdf',
      mediaType: 'application/pdf',
    });
    expect(world.renderer.reportPdf).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'DRILL report · INC-900' }),
    );
  });

  it('writes the PDF’s times in the zone of the entity the drill exercised', async () => {
    const world = drillWorld();
    await world.service.start({ ...startInput, entityId: 'northwind-holdings' }, CALLER);
    await world.service.end(
      { drillId: 'drill-1', idempotencyKey: startInput.idempotencyKey },
      CALLER,
    );
    await world.service.exportReport({ drillId: 'drill-1', format: 'pdf' }, CALLER);
    expect(world.renderer.reportPdf).toHaveBeenLastCalledWith(
      expect.objectContaining({
        meta: expect.arrayContaining([expect.arrayContaining([expect.stringContaining('EST')])]),
      }),
    );
  });
});
