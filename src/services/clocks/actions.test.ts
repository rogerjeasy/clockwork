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

describe('recordSubmission', () => {
  const DORA_INTERMEDIATE = 'northwind-payments:eu-dora:intermediate';
  const GDPR = 'northwind-payments:eu-gdpr:supervisory_authority';
  const DPO: ProjectAccess = { roles: ['dpo'], source: 'mapped', jiraAdmin: false };

  /** DORA classified major at 15:00, so the initial notification is due at 19:00. */
  async function majorDora(options: Parameters<typeof service>[0] = {}) {
    const setup = service(options);
    await setup.clocks.recordDecision(
      'INC-412',
      'acc-tomasz',
      decide('eu-dora', 'major', ['northwind-payments']),
    );
    setup.setNow('2026-11-25T18:50:00.000Z');
    return setup;
  }
  const submit = (overrides: Record<string, unknown> = {}) => ({
    obligationKey: DORA,
    submittedAt: '2026-11-25T18:40:00.000Z',
    channel: 'portal' as const,
    reference: 'CBI-2026-0412',
    idempotencyKey: key(),
    ...overrides,
  });

  it('closes the obligation at the stated time, keeps its own time beside it, and starts what depends on it', async () => {
    const { clocks, incidents } = await majorDora();
    const before = await clocks.getBoard('INC-412', 'acc-tomasz');
    expect(obligation(before, DORA)).toMatchObject({ actions: { recordSubmission: true } });
    expect(obligation(before, DORA_INTERMEDIATE)).toMatchObject({ state: 'not_started' });

    const board = await clocks.recordSubmission('INC-412', 'acc-tomasz', submit());
    expect(obligation(board, DORA)).toMatchObject({
      state: 'submitted',
      submission: {
        submittedAt: '2026-11-25T18:40:00.000Z',
        recordedAt: '2026-11-25T18:50:00.000Z',
        recordedBy: 'acc-tomasz',
        channel: 'portal',
        reference: 'CBI-2026-0412',
      },
      actions: { recordSubmission: false },
    });
    // The intermediate report runs from the stated time, not the recording time.
    expect(obligation(board, DORA_INTERMEDIATE)).toMatchObject({
      state: 'running',
      startedAt: '2026-11-25T18:40:00.000Z',
    });
    expect(incidents.applied.at(-1)).toMatchObject({
      actor: 'acc-tomasz',
      at: '2026-11-25T18:50:00.000Z',
      change: { kind: 'submission' },
    });
  });

  it('accepts a notice filed before the decision was entered, but never before awareness', async () => {
    // Filed at 14:30, classified in Clockwork at 15:00: the truth is 14:30.
    const { clocks } = await majorDora();
    const board = await clocks.recordSubmission(
      'INC-412',
      'acc-tomasz',
      submit({ submittedAt: '2026-11-25T14:30:00.000Z' }),
    );
    expect(obligation(board, DORA_INTERMEDIATE)).toMatchObject({
      startedAt: '2026-11-25T14:30:00.000Z',
    });
    const other = await majorDora();
    await expect(
      other.clocks.recordSubmission(
        'INC-412',
        'acc-tomasz',
        submit({ submittedAt: '2026-11-25T13:59:00.000Z' }),
      ),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('refuses a time in the future, but takes a device clock a little ahead as the server’s time', async () => {
    const { clocks } = await majorDora();
    await expect(
      clocks.recordSubmission(
        'INC-412',
        'acc-tomasz',
        submit({ submittedAt: '2026-11-25T18:53:00.000Z' }),
      ),
    ).rejects.toBeInstanceOf(ValidationError);
    const board = await clocks.recordSubmission(
      'INC-412',
      'acc-tomasz',
      submit({ submittedAt: '2026-11-25T18:51:00Z' }),
    );
    expect(obligation(board, DORA)).toMatchObject({
      submission: { submittedAt: '2026-11-25T18:50:00.000Z' },
    });
  });

  it('stores the stated time in one form, whatever precision it was sent with', async () => {
    const { clocks } = await majorDora();
    const board = await clocks.recordSubmission(
      'INC-412',
      'acc-tomasz',
      submit({ submittedAt: '2026-11-25T18:40:00Z' }),
    );
    expect(obligation(board, DORA)).toMatchObject({
      submission: { submittedAt: '2026-11-25T18:40:00.000Z' },
    });
  });

  it('holds a following report back to the submission it follows', async () => {
    const { clocks } = await majorDora();
    await clocks.recordSubmission('INC-412', 'acc-tomasz', submit());
    await expect(
      clocks.recordSubmission(
        'INC-412',
        'acc-tomasz',
        submit({ obligationKey: DORA_INTERMEDIATE, submittedAt: '2026-11-25T18:30:00.000Z' }),
      ),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('answers a retry with the board, and refuses its key reused for other content', async () => {
    const { clocks, incidents } = await majorDora();
    const input = submit();
    await clocks.recordSubmission('INC-412', 'acc-tomasz', input);
    const again = await clocks.recordSubmission('INC-412', 'acc-tomasz', input);
    expect(obligation(again, DORA)).toMatchObject({ state: 'submitted' });
    expect(
      incidents.applied.filter((request) => request.change.kind === 'submission'),
    ).toHaveLength(1);
    await expect(
      clocks.recordSubmission('INC-412', 'acc-tomasz', { ...input, channel: 'email' }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('refuses a second submission, and one for a clock that has not started', async () => {
    const { clocks } = await majorDora();
    await clocks.recordSubmission('INC-412', 'acc-tomasz', submit());
    await expect(clocks.recordSubmission('INC-412', 'acc-tomasz', submit())).rejects.toBeInstanceOf(
      ValidationError,
    );
    const fresh = await majorDora();
    // The intermediate report waits for the initial notification.
    await expect(
      fresh.clocks.recordSubmission(
        'INC-412',
        'acc-tomasz',
        submit({ obligationKey: DORA_INTERMEDIATE }),
      ),
    ).rejects.toBeInstanceOf(RuleError);
  });

  it('asks for the decision before a provisional deadline can be met', async () => {
    const { clocks, setNow } = service();
    setNow('2026-11-25T18:50:00.000Z');
    await expect(
      clocks.recordSubmission('INC-412', 'acc-tomasz', submit({ obligationKey: GDPR })),
    ).rejects.toBeInstanceOf(RuleError);
    const board = await clocks.getBoard('INC-412', 'acc-tomasz');
    expect(obligation(board, GDPR)).toMatchObject({ actions: { recordSubmission: false } });
  });

  it('lets the DPO file for data-risk regimes only, and never Legal', async () => {
    const dpo = service({ access: DPO });
    await dpo.clocks.recordDecision(
      'INC-412',
      'acc-priya',
      decide('eu-gdpr', 'risk', ['northwind-payments']),
    );
    dpo.setNow('2026-11-25T18:50:00.000Z');
    const board = await dpo.clocks.recordSubmission(
      'INC-412',
      'acc-priya',
      submit({ obligationKey: GDPR, channel: 'email', reference: null }),
    );
    expect(obligation(board, GDPR)).toMatchObject({ state: 'submitted' });

    // The regime's permission is checked before its rules, so a DPO learns nothing of DORA's state.
    await expect(
      dpo.clocks.recordSubmission('INC-412', 'acc-priya', submit()),
    ).rejects.toBeInstanceOf(PermissionError);
    const legal = await majorDora({
      access: { roles: ['legal'], source: 'mapped', jiraAdmin: false },
    });
    await expect(
      legal.clocks.recordSubmission('INC-412', 'acc-daniel', submit()),
    ).rejects.toBeInstanceOf(PermissionError);
  });

  it('refuses an obligation that is not on this incident', async () => {
    const { clocks } = await majorDora();
    await expect(
      clocks.recordSubmission('INC-412', 'acc-tomasz', submit({ obligationKey: 'nope:nope:nope' })),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('closes a hand-added obligation too', async () => {
    const { clocks, setNow } = service();
    await clocks.addManual('INC-412', 'acc-tomasz', {
      label: 'Notify Acme Ltd',
      counterpart: 'Acme Ltd',
      dueAt: '2026-11-26T15:00:00.000Z',
      ownerAccountId: null,
      idempotencyKey: key(),
    });
    setNow('2026-11-25T18:50:00.000Z');
    const board = await clocks.getBoard('INC-412', 'acc-tomasz');
    const manual = board.obligations.find((o) => o.source.kind === 'manual');
    if (!manual) throw new Error('expected the hand-added obligation');
    // Emailed at 14:30, before the obligation was typed in at 15:00.
    const after = await clocks.recordSubmission(
      'INC-412',
      'acc-tomasz',
      submit({
        obligationKey: manual.key,
        submittedAt: '2026-11-25T14:30:00.000Z',
        channel: 'email',
        reference: null,
      }),
    );
    expect(obligation(after, manual.key)).toMatchObject({ state: 'submitted' });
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
