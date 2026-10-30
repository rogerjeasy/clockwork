import { createHash } from 'node:crypto';
import type { EntityProfile, Regime } from '@clockwork/shared/rules';
import { describe, expect, it } from 'vitest';
import { BUILTIN_REGIMES, DEMO_PROFILE } from '../../domain/rules/builtin';
import {
  ConfigError,
  NotFoundError,
  PermissionError,
  RuleError,
  ValidationError,
} from '../../platform/errors';
import type { ProjectAccess } from '../../ports/access';
import {
  createMemoryIncidentStore,
  createMemoryProfileStore,
  createRecordingEvents,
  fakeJira,
  fixedAccess,
} from '../../testing/fakes';
import { createClockService } from './clockService';

const ISSUE = {
  id: '10042',
  key: 'INC-412',
  projectKey: 'INC',
  createdAt: '2026-11-25T14:00:00.000Z',
};
const COMPLIANCE: ProjectAccess = { roles: ['compliance'], source: 'mapped', jiraAdmin: false };
const SEC = 'northwind-holdings:us-sec-8k:item_1_05';
const DORA = 'northwind-payments:eu-dora:initial';
let keys = 0;
const key = () => `00000000-0000-4000-8000-${String((keys += 1)).padStart(12, '0')}`;

function service(
  options: {
    access?: ProjectAccess;
    profile?: boolean | EntityProfile;
    regimes?: readonly Regime[];
  } = {},
) {
  let now = '2026-11-25T15:00:00.000Z';
  const incidents = createMemoryIncidentStore();
  const events = createRecordingEvents();
  const clocks = createClockService({
    jira: fakeJira(ISSUE),
    incidents,
    profiles: createMemoryProfileStore(
      options.profile === false
        ? null
        : options.profile === true || options.profile === undefined
          ? DEMO_PROFILE
          : options.profile,
    ),
    access: fixedAccess(options.access ?? COMPLIANCE),
    regimes: options.regimes ?? BUILTIN_REGIMES,
    demoProfile: DEMO_PROFILE,
    now: () => now,
    newId: () => key(),
    sha256: (input: string) => createHash('sha256').update(input).digest('hex'),
    events,
  });
  return {
    clocks,
    incidents,
    events,
    setNow: (at: string) => {
      now = at;
    },
  };
}

const decide = (regimeId: string, outcome: string, entityIds: string[]) => ({
  regimeId,
  outcome,
  entityIds,
  rationale: 'Assessed on the bridge',
  idempotencyKey: key(),
});

const obligation = (board: { obligations: readonly { key: string }[] }, k: string) =>
  board.obligations.find((o) => o.key === k);

describe('recordDecision', () => {
  it('records the decision at the server time, as the caller, and returns the new board', async () => {
    const { clocks, incidents } = service();
    const board = await clocks.recordDecision(
      'INC-412',
      'acc-tomasz',
      decide('us-sec-8k', 'material', ['northwind-holdings']),
    );
    expect(obligation(board, SEC)).toMatchObject({
      state: 'running',
      dueAt: '2026-12-02T22:30:00.000Z',
      decision: { outcome: 'material', outcomeLabel: 'Material cybersecurity incident' },
    });
    expect(incidents.applied).toHaveLength(1);
    expect(incidents.applied[0]).toMatchObject({
      issueKey: 'INC-412',
      actor: 'acc-tomasz',
      at: '2026-11-25T15:00:00.000Z',
      change: {
        kind: 'decision',
        rationale: 'Assessed on the bridge',
        decision: {
          decidedAt: '2026-11-25T15:00:00.000Z',
          decidedBy: 'acc-tomasz',
          kind: 'materiality',
        },
      },
    });
  });

  it('tells other open panels the board changed, naming who changed it', async () => {
    const { clocks, events } = service();
    await clocks.recordDecision(
      'INC-412',
      'acc-tomasz',
      decide('us-sec-8k', 'material', ['northwind-holdings']),
    );
    expect(events.sent).toEqual(['acc-tomasz']);
  });

  it('answers a retried request with the board instead of applying it twice', async () => {
    const { clocks, incidents, events } = service();
    const input = decide('us-sec-8k', 'material', ['northwind-holdings']);
    await clocks.recordDecision('INC-412', 'acc-tomasz', input);
    const again = await clocks.recordDecision('INC-412', 'acc-tomasz', input);
    expect(incidents.applied).toHaveLength(1);
    expect(events.sent).toHaveLength(1);
    expect(obligation(again, SEC)).toMatchObject({ state: 'running' });
  });

  it('refuses a key reused for other content or on another incident', async () => {
    const { clocks } = service();
    const input = decide('us-sec-8k', 'material', ['northwind-holdings']);
    await clocks.recordDecision('INC-412', 'acc-tomasz', input);
    await expect(
      clocks.recordDecision('INC-412', 'acc-tomasz', { ...input, outcome: 'not_material' }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(clocks.recordDecision('INC-999', 'acc-tomasz', input)).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  it('re-validates and retries when another write lands first', async () => {
    const { clocks, incidents } = service();
    incidents.conflictNext();
    await clocks.recordDecision(
      'INC-412',
      'acc-tomasz',
      decide('us-sec-8k', 'material', ['northwind-holdings']),
    );
    expect(incidents.applied).toHaveLength(1);
  });

  it('gives up with a retryable error when writes keep colliding', async () => {
    const { clocks, incidents } = service();
    incidents.conflictNext(10);
    await expect(
      clocks.recordDecision(
        'INC-412',
        'acc-tomasz',
        decide('us-sec-8k', 'material', ['northwind-holdings']),
      ),
    ).rejects.toMatchObject({ code: 'UPSTREAM_UNAVAILABLE', retryable: true });
  });

  it('refuses a decision for a regime that is not yet in force', async () => {
    await expect(
      service().clocks.recordDecision(
        'INC-412',
        'acc-tomasz',
        decide('uk-fca-pra', 'reportable', ['northwind-payments']),
      ),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it.each([
    ['an unknown regime', decide('eu-unknown', 'major', ['northwind-payments'])],
    [
      'an outcome the regime does not define',
      decide('eu-dora', 'catastrophic', ['northwind-payments']),
    ],
    ['an entity the regime does not apply to', decide('eu-dora', 'major', ['northwind-holdings'])],
    ['an entity not in the profile', decide('eu-dora', 'major', ['acme'])],
  ])('refuses %s', async (_label, input) => {
    await expect(
      service().clocks.recordDecision('INC-412', 'acc-tomasz', input),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('refuses a DPO recording a classification, but not a data-risk decision', async () => {
    const dpo = service({ access: { roles: ['dpo'], source: 'mapped', jiraAdmin: false } }).clocks;
    await expect(
      dpo.recordDecision(
        'INC-412',
        'acc-daniel',
        decide('eu-dora', 'major', ['northwind-payments']),
      ),
    ).rejects.toBeInstanceOf(PermissionError);
    await expect(
      dpo.recordDecision(
        'INC-412',
        'acc-daniel',
        decide('eu-gdpr', 'risk', ['northwind-payments']),
      ),
    ).resolves.toBeDefined();
  });

  it('needs an entity profile first', async () => {
    await expect(
      service({ profile: false }).clocks.recordDecision(
        'INC-412',
        'acc-tomasz',
        decide('eu-dora', 'major', ['northwind-payments']),
      ),
    ).rejects.toBeInstanceOf(ConfigError);
  });
});

describe('pause, resume and extend', () => {
  const pausable = BUILTIN_REGIMES.map((regime) =>
    regime.id === 'us-sec-8k'
      ? {
          ...regime,
          obligations: regime.obligations.map((o) => ({
            ...o,
            clocks: o.clocks.map((c) => ({ ...c, pausable: true })),
          })),
        }
      : regime,
  );

  async function decided(regimes: readonly Regime[] = BUILTIN_REGIMES) {
    const context = service({ regimes });
    await context.clocks.recordDecision(
      'INC-412',
      'acc-tomasz',
      decide('us-sec-8k', 'material', ['northwind-holdings']),
    );
    return context;
  }

  it('pauses a pausable clock bound to the due time the caller saw, then resumes it', async () => {
    const { clocks, setNow } = await decided(pausable);
    const paused = await clocks.pause('INC-412', 'acc-tomasz', {
      obligationKey: SEC,
      expectedDueAt: '2026-12-02T22:30:00.000Z',
      reason: 'Law-enforcement request',
      idempotencyKey: key(),
    });
    expect(obligation(paused, SEC)).toMatchObject({ state: 'paused' });
    setNow('2026-11-26T15:00:00.000Z');
    const resumed = await clocks.resume('INC-412', 'acc-tomasz', {
      obligationKey: SEC,
      idempotencyKey: key(),
    });
    expect(obligation(resumed, SEC)).toMatchObject({
      state: 'running',
      dueAt: '2026-12-03T22:30:00.000Z',
    });
  });

  it('answers a retried extension with the board, not with "this deadline changed"', async () => {
    const { clocks, incidents } = await decided();
    const input = {
      obligationKey: SEC,
      expectedDueAt: '2026-12-02T22:30:00.000Z',
      newDueAt: '2027-01-01T22:30:00.000Z',
      grantedBy: 'U.S. Attorney General',
      reason: 'Item 1.05(c) delay',
      idempotencyKey: key(),
    };
    await clocks.extend('INC-412', 'acc-tomasz', input);
    const again = await clocks.extend('INC-412', 'acc-tomasz', input);
    expect(obligation(again, SEC)).toMatchObject({ dueAt: '2027-01-01T22:30:00.000Z' });
    expect(incidents.applied).toHaveLength(2);
  });

  it('lets only the first of two extensions of the same seen deadline land', async () => {
    const { clocks } = await decided();
    const extend = (newDueAt: string) =>
      clocks.extend('INC-412', 'acc-tomasz', {
        obligationKey: SEC,
        expectedDueAt: '2026-12-02T22:30:00.000Z',
        newDueAt,
        grantedBy: 'AG',
        reason: 'x',
        idempotencyKey: key(),
      });
    await extend('2027-01-01T22:30:00.000Z');
    await expect(extend('2027-02-01T22:30:00.000Z')).rejects.toBeInstanceOf(ValidationError);
  });

  it('refuses to extend a provisional deadline that still awaits its decision', async () => {
    const { clocks } = service();
    await expect(
      clocks.extend('INC-412', 'acc-tomasz', {
        obligationKey: DORA,
        expectedDueAt: '2026-11-26T14:00:00.000Z',
        newDueAt: '2026-11-27T14:00:00.000Z',
        grantedBy: 'CBI',
        reason: 'x',
        idempotencyKey: key(),
      }),
    ).rejects.toBeInstanceOf(RuleError);
  });

  it('refuses to pause a clock its rule does not mark pausable', async () => {
    const { clocks } = await decided();
    await expect(
      clocks.pause('INC-412', 'acc-tomasz', {
        obligationKey: SEC,
        expectedDueAt: '2026-12-02T22:30:00.000Z',
        reason: 'x',
        idempotencyKey: key(),
      }),
    ).rejects.toBeInstanceOf(RuleError);
  });

  it('refuses a pause or extension bound to a due time that has since changed', async () => {
    const { clocks } = await decided(pausable);
    const stale = {
      obligationKey: SEC,
      expectedDueAt: '2026-12-01T22:30:00.000Z',
      reason: 'x',
      idempotencyKey: key(),
    };
    await expect(clocks.pause('INC-412', 'acc-tomasz', stale)).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(
      clocks.extend('INC-412', 'acc-tomasz', {
        ...stale,
        newDueAt: '2027-01-01T22:30:00.000Z',
        grantedBy: 'AG',
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('refuses a second pause and a resume with nothing paused', async () => {
    const { clocks } = await decided(pausable);
    const pause = { obligationKey: SEC, expectedDueAt: '2026-12-02T22:30:00.000Z', reason: 'x' };
    await expect(
      clocks.resume('INC-412', 'acc-tomasz', { obligationKey: SEC, idempotencyKey: key() }),
    ).rejects.toBeInstanceOf(ValidationError);
    await clocks.pause('INC-412', 'acc-tomasz', { ...pause, idempotencyKey: key() });
    await expect(
      clocks.pause('INC-412', 'acc-tomasz', { ...pause, idempotencyKey: key() }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('records an extension that moves the deadline later, with who granted it', async () => {
    const { clocks } = await decided();
    const board = await clocks.extend('INC-412', 'acc-tomasz', {
      obligationKey: SEC,
      expectedDueAt: '2026-12-02T22:30:00.000Z',
      newDueAt: '2027-01-01T22:30:00.000Z',
      grantedBy: 'U.S. Attorney General',
      reason: 'Item 1.05(c) delay',
      idempotencyKey: key(),
    });
    expect(obligation(board, SEC)).toMatchObject({
      dueAt: '2027-01-01T22:30:00.000Z',
      adjustments: { extension: { grantedBy: 'U.S. Attorney General' } },
    });
  });

  it('refuses an extension that is not later than the current deadline', async () => {
    const { clocks } = await decided();
    await expect(
      clocks.extend('INC-412', 'acc-tomasz', {
        obligationKey: SEC,
        expectedDueAt: '2026-12-02T22:30:00.000Z',
        newDueAt: '2026-12-01T22:30:00.000Z',
        grantedBy: 'AG',
        reason: 'x',
        idempotencyKey: key(),
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('refuses an obligation that does not exist or has no deadline yet', async () => {
    const { clocks } = await decided();
    const input = {
      expectedDueAt: '2026-12-02T22:30:00.000Z',
      newDueAt: '2027-01-01T22:30:00.000Z',
      grantedBy: 'AG',
      reason: 'x',
    };
    await expect(
      clocks.extend('INC-412', 'acc-tomasz', {
        ...input,
        obligationKey: 'nope',
        idempotencyKey: key(),
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      clocks.extend('INC-412', 'acc-tomasz', {
        ...input,
        obligationKey: 'northwind-payments:eu-dora:intermediate',
        idempotencyKey: key(),
      }),
    ).rejects.toBeInstanceOf(RuleError);
  });

  it('needs a Compliance Owner or Legal Approver', async () => {
    const { clocks } = service({ access: { roles: ['dpo'], source: 'mapped', jiraAdmin: false } });
    await expect(
      clocks.extend('INC-412', 'acc-daniel', {
        obligationKey: DORA,
        expectedDueAt: '2026-11-26T14:00:00.000Z',
        newDueAt: '2026-11-27T14:00:00.000Z',
        grantedBy: 'CBI',
        reason: 'x',
        idempotencyKey: key(),
      }),
    ).rejects.toBeInstanceOf(PermissionError);
  });
});

describe('addManual', () => {
  it('adds an obligation the rules do not cover', async () => {
    const board = await service().clocks.addManual('INC-412', 'acc-tomasz', {
      label: 'Notify Acme Ltd under contract C-2041',
      counterpart: 'Acme Ltd',
      dueAt: '2026-11-26T14:00:00.000Z',
      ownerAccountId: 'acc-jlee',
      idempotencyKey: key(),
    });
    expect(board.obligations.at(-1)).toMatchObject({
      label: 'Notify Acme Ltd under contract C-2041',
      ownerAccount: 'acc-jlee',
      source: { kind: 'manual', createdBy: 'acc-tomasz' },
    });
  });

  it('adds an obligation with no owner yet', async () => {
    const board = await service().clocks.addManual('INC-412', 'acc-tomasz', {
      label: 'Notify Globex',
      counterpart: 'Globex',
      dueAt: '2026-11-26T14:00:00.000Z',
      ownerAccountId: null,
      idempotencyKey: key(),
    });
    expect(board.obligations.at(-1)).toMatchObject({ ownerAccount: null, state: 'running' });
  });

  it('needs a Compliance Owner or Legal Approver', async () => {
    await expect(
      service({ access: { roles: [], source: 'none', jiraAdmin: false } }).clocks.addManual(
        'INC-412',
        'acc-x',
        {
          label: 'x',
          counterpart: 'y',
          dueAt: '2026-11-26T14:00:00.000Z',
          ownerAccountId: null,
          idempotencyKey: key(),
        },
      ),
    ).rejects.toBeInstanceOf(PermissionError);
  });
});

describe('useDemoProfile', () => {
  const ADMIN: ProjectAccess = { roles: [], source: 'none', jiraAdmin: true };

  it('loads the demo profile on an installation without one', async () => {
    const { clocks, events } = service({ profile: false, access: ADMIN });
    const board = await clocks.useDemoProfile('INC-412', 'acc-admin');
    expect(board.profile).toEqual({ status: 'configured', name: 'Northwind group (demo)' });
    expect(events.sent).toEqual(['acc-admin']);
  });

  it('answers a repeated load, or a second admin, with the board', async () => {
    const { clocks, events } = service({ access: ADMIN });
    await expect(clocks.useDemoProfile('INC-412', 'acc-admin')).resolves.toMatchObject({
      profile: { status: 'configured' },
    });
    expect(events.sent).toEqual([]);
  });

  it('never replaces a profile that is not the demo profile', async () => {
    const own = { ...DEMO_PROFILE, name: 'Acme group' };
    const { clocks } = service({ profile: own, access: ADMIN });
    await expect(clocks.useDemoProfile('INC-412', 'acc-admin')).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  it('needs a Jira admin: project admins acting as Compliance Owner may not', async () => {
    const { clocks } = service({
      profile: false,
      access: { roles: ['compliance'], source: 'project_admin', jiraAdmin: false },
    });
    await expect(clocks.useDemoProfile('INC-412', 'acc-priya')).rejects.toBeInstanceOf(
      PermissionError,
    );
  });
});
