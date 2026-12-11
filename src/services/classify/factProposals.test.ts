import { createHash } from 'node:crypto';
import type { AgentFactProposal, InputOf } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import { BUILTIN_REGIMES, DEMO_CATALOGUE, DEMO_PROFILE } from '../../domain/rules/builtin';
import { NotFoundError, PermissionError, ValidationError } from '../../platform/errors';
import type { ProjectAccess } from '../../ports/access';
import {
  createMemoryIncidentStore,
  createMemoryProfileStore,
  createRecordingEvents,
  fakeIncidentText,
  fakeJira,
  fixedAccess,
} from '../../testing/fakes';
import { createMemoryCatalogueStore, fakeOrganizations } from '../../testing/impactFakes';
import { createClassifyService } from './classifyService';

// ADR-49: an agent proposes Classify fact values, each with a quote the server
// finds in the incident's own words; a person accepts or dismisses each.

const ISSUE = {
  id: '10042',
  key: 'INC-412',
  projectKey: 'INC',
  createdAt: '2026-11-14T01:12:00.000Z',
};
const NOW = '2026-11-14T01:44:00.000Z';
const NP = 'northwind-payments';
const RESPONDER: ProjectAccess = {
  roles: [],
  source: 'none',
  jiraAdmin: false,
  canEditIssues: true,
};
const VIEWER: ProjectAccess = { ...RESPONDER, canEditIssues: false };

const DESCRIPTION = [
  'Card authorisations are failing for merchants across the EU.',
  'Responder update: 18% of our clients',
  'cannot take card payments.',
].join('\n');
const COMMENTS = {
  '10021': 'The card schemes estimate 3 hours before authorisations recover.',
  '10030': 'Legal only: 40% of clients affected, do not share yet.',
  '10044': 'Revised: the schemes now expect 4 hours in total.',
};
// Comment 10030 is visible only to a role or group (Jira comment visibility).
const RESTRICTED = ['10030'];

let keys = 0;
const key = () => `00000000-0000-4000-8000-${String((keys += 1)).padStart(12, '0')}`;

function setup(options: { access?: ProjectAccess; profile?: boolean } = {}) {
  const incidents = createMemoryIncidentStore();
  // The demo incident: auth-gateway and card-vault affected.
  incidents.applied.push({
    issueId: ISSUE.id,
    issueKey: ISSUE.key,
    expectedHead: null,
    idempotencyKey: 'seed',
    requestHash: 'seed',
    change: {
      kind: 'impact_services',
      services: [
        { id: 'auth-gateway', name: 'auth-gateway' },
        { id: 'card-vault', name: 'card-vault' },
      ],
      reason: null,
      by: 'acc-tomasz',
      at: '2026-11-14T01:20:00.000Z',
    },
    actor: 'acc-tomasz',
    at: '2026-11-14T01:20:00.000Z',
  });
  let ids = 0;
  const text = fakeIncidentText(DESCRIPTION, COMMENTS, RESTRICTED);
  const service = createClassifyService({
    jira: fakeJira({ ...ISSUE, resolvedAt: null }, [
      { accountId: 'acc-maya', displayName: 'Maya Lind' },
      { accountId: 'acc-tomasz', displayName: 'Tomasz Nowak' },
    ]),
    incidents,
    profiles: createMemoryProfileStore(options.profile === false ? null : DEMO_PROFILE),
    catalogue: createMemoryCatalogueStore(DEMO_CATALOGUE),
    organizations: fakeOrganizations([]),
    access: fixedAccess(options.access ?? RESPONDER),
    regimes: BUILTIN_REGIMES,
    now: () => NOW,
    sha256: (input: string) => createHash('sha256').update(input).digest('hex'),
    events: createRecordingEvents(),
    incidentText: text,
    newId: () => `fp-${String((ids += 1))}`,
  });
  const kinds = () => incidents.applied.map((request) => request.change.kind);
  return { service, incidents, text, kinds };
}

const share = (overrides: Partial<AgentFactProposal> = {}): AgentFactProposal => ({
  factPath: 'incident.clientsAffectedPercent',
  entityId: NP,
  value: 18,
  quote: '18% of our clients cannot take card payments',
  source: 'description',
  ...overrides,
});
const downtime = (overrides: Partial<AgentFactProposal> = {}): AgentFactProposal => ({
  factPath: 'incident.downtimeHours',
  entityId: NP,
  value: 3,
  quote: 'estimate 3 hours before authorisations recover',
  source: 'comment',
  commentId: '10021',
  ...overrides,
});
const record = (
  path: InputOf<'v1.facts.record'>['path'],
  value: number,
  proposalId?: string,
): InputOf<'v1.facts.record'> => ({
  path,
  entityId: NP,
  entry: { kind: 'value', value },
  note: null,
  ...(proposalId !== undefined && { proposalId }),
  idempotencyKey: key(),
});

describe('ClassifyService.proposeFacts: the quote (ADR-49)', () => {
  it('records a quote that differs from the incident only by whitespace or a line break', async () => {
    const { service, kinds } = setup();
    await expect(service.proposeFacts('INC-412', 'acc-maya', [share()])).resolves.toEqual({
      recorded: 1,
      refused: [],
    });
    expect(kinds()).toEqual(['impact_services', 'fact_proposed']);
    const view = await service.get('INC-412', 'acc-tomasz');
    expect(view.proposals).toEqual([
      {
        id: 'fp-1',
        path: 'incident.clientsAffectedPercent',
        entityId: NP,
        value: 18,
        quote: '18% of our clients cannot take card payments',
        source: 'description',
        commentId: null,
        via: 'agent',
        by: 'acc-maya',
        at: NOW,
        differs: false,
      },
    ]);
    // A proposal is never a fact: the checklist still reads it as unknown.
    expect(view.facts.find((f) => f.path === 'incident.clientsAffectedPercent')?.value).toBeNull();
    expect(view.people).toContainEqual({ accountId: 'acc-maya', displayName: 'Maya Lind' });
  });

  it('refuses a quote that differs in any word, and records the rest', async () => {
    const { service } = setup();
    const answer = await service.proposeFacts('INC-412', 'acc-maya', [
      share({ quote: '18% of all clients cannot take card payments' }),
      downtime(),
    ]);
    expect(answer.recorded).toBe(1);
    expect(answer.refused).toEqual([
      {
        factPath: 'incident.clientsAffectedPercent',
        reason: expect.stringMatching(/^The quote is not in the description word for word/),
      },
    ]);
    const view = await service.get('INC-412', 'acc-tomasz');
    expect(view.proposals?.map((p) => [p.path, p.source, p.commentId])).toEqual([
      ['incident.downtimeHours', 'comment', '10021'],
    ]);
  });

  it('reads the description and each quoted comment once, and only those', async () => {
    const { service, text } = setup();
    await service.proposeFacts('INC-412', 'acc-maya', [downtime(), downtime({ value: 4 })]);
    expect(text.reads).toEqual(['INC-412:comment:10021']);
  });

  it('refuses a comment quote without a comment id, or from a comment the user cannot see', async () => {
    const { service, kinds } = setup();
    const unnamed: AgentFactProposal = {
      factPath: 'incident.downtimeHours',
      entityId: NP,
      value: 3,
      quote: 'estimate 3 hours before authorisations recover',
      source: 'comment',
    };
    const answer = await service.proposeFacts('INC-412', 'acc-maya', [
      unnamed,
      downtime({ commentId: '99' }),
    ]);
    expect(answer).toEqual({
      recorded: 0,
      refused: [
        { factPath: 'incident.downtimeHours', reason: expect.stringMatching(/commentId/) },
        { factPath: 'incident.downtimeHours', reason: expect.stringMatching(/^Comment 99 is not/) },
      ],
    });
    expect(kinds()).toEqual(['impact_services']);
  });
});

describe('ClassifyService.proposeFacts: a comment only some people may read', () => {
  it('refuses its words, which would reach everyone who sees the incident, and records nothing', async () => {
    const { service, kinds } = setup();
    const answer = await service.proposeFacts('INC-412', 'acc-maya', [
      {
        factPath: 'incident.clientsAffectedPercent',
        entityId: NP,
        value: 40,
        quote: '40% of clients affected',
        source: 'comment',
        commentId: '10030',
      },
    ]);
    expect(answer).toEqual({
      recorded: 0,
      refused: [
        {
          factPath: 'incident.clientsAffectedPercent',
          reason:
            'Comment 10030 is visible only to some people, so its words cannot go on the record. Quote the description or an unrestricted comment.',
        },
      ],
    });
    expect(kinds()).toEqual(['impact_services']);
  });
});

describe('ClassifyService.proposeFacts: the fact and its value', () => {
  it('refuses an unknown fact, a value that does not fit, and a scope that does not', async () => {
    const { service } = setup();
    const answer = await service.proposeFacts('INC-412', 'acc-maya', [
      share({ factPath: 'incident.mood' }),
      share({ value: 180 }),
      share({ value: 'many' }),
      share({ entityId: null }),
      share({ entityId: 'northwind-mars' }),
      share({ factPath: 'incident.maliciousIntent', entityId: NP, value: 'confirmed' }),
    ]);
    expect(answer.recorded).toBe(0);
    expect(answer.refused.map((r) => r.reason)).toEqual([
      expect.stringMatching(/^Clockwork has no fact "incident.mood"/),
      'This value does not fit "Share of clients of the service affected": give a number from 0 to 100.',
      'This value does not fit "Share of clients of the service affected": give a number from 0 to 100.',
      'Say which legal entity this fact is about.',
      'This legal entity is not in the entity profile.',
      'This fact is about the incident as a whole, not one entity.',
    ]);
  });

  it('names the choices a choice fact takes', async () => {
    const { service } = setup();
    const answer = await service.proposeFacts('INC-412', 'acc-maya', [
      share({ factPath: 'incident.maliciousIntent', entityId: null, value: 'perhaps' }),
      share({ factPath: 'incident.dataImpact', entityId: null, value: ['integrity', 'integrity'] }),
      share({ factPath: 'incident.personalDataAffected', entityId: null, value: 1 }),
      share({ factPath: 'incident.apparentRootCause', entityId: null, value: ['PRB-12'] }),
    ]);
    expect(answer.refused.map((r) => r.reason)).toEqual([
      expect.stringMatching(/give one of none, suspected, confirmed\.$/),
      expect.stringMatching(/give a list of distinct choices from availability/),
      expect.stringMatching(/give true or false\.$/),
      expect.stringMatching(/give a short text of at most 64 characters\.$/),
    ]);
  });

  it('refuses a fact Clockwork fills itself, whether always computed or derived now', async () => {
    const { service } = setup();
    const answer = await service.proposeFacts('INC-412', 'acc-maya', [
      share({ factPath: 'incident.durationHours', entityId: null, value: 3 }),
      share({ factPath: 'incident.clientsAffected', value: 40 }),
    ]);
    expect(answer.recorded).toBe(0);
    expect(answer.refused.map((r) => r.reason)).toEqual([
      expect.stringMatching(/^Clockwork fills "Duration" itself/),
      expect.stringMatching(/^Clockwork fills "Clients affected" itself/),
    ]);
  });

  it('refuses a fact none of the checklists asks for', async () => {
    const { service } = setup();
    const answer = await service.proposeFacts('INC-412', 'acc-maya', [
      share({ factPath: 'incident.ukUserHoursLost', value: 3 }),
    ]);
    expect(answer.refused[0]?.reason).toMatch(/^None of this incident's checklists asks for/);
  });

  it('records a proposal for a fact a person already recorded, marked as different', async () => {
    const { service } = setup();
    await service.recordFact(
      'INC-412',
      'acc-tomasz',
      record('incident.clientsAffectedPercent', 12),
    );
    await service.proposeFacts('INC-412', 'acc-maya', [share()]);
    const view = await service.get('INC-412', 'acc-tomasz');
    expect(view.proposals?.[0]?.differs).toBe(true);
    // Still the person's value until a person accepts the proposal.
    expect(view.facts.find((f) => f.path === 'incident.clientsAffectedPercent')?.value).toBe(12);
  });
});

describe('ClassifyService.proposeFacts: who and how often', () => {
  it('needs the right to enter facts and an entity profile', async () => {
    await expect(
      setup({ access: VIEWER }).service.proposeFacts('INC-412', 'acc-maya', [share()]),
    ).rejects.toBeInstanceOf(PermissionError);
    await expect(
      setup({ profile: false }).service.proposeFacts('INC-412', 'acc-maya', [share()]),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('answers a retry of the same proposals without recording them twice', async () => {
    const { service, kinds } = setup();
    await service.proposeFacts('INC-412', 'acc-maya', [share(), share({ value: 180 })]);
    await expect(
      service.proposeFacts('INC-412', 'acc-maya', [share(), share({ value: 180 })]),
    ).resolves.toMatchObject({
      recorded: 1,
      refused: [{ factPath: 'incident.clientsAffectedPercent' }],
    });
    expect(kinds()).toEqual(['impact_services', 'fact_proposed']);
  });

  it('records a proposal again after a person dismissed it, and says it waits', async () => {
    const { service, kinds } = setup();
    await service.proposeFacts('INC-412', 'acc-maya', [share()]);
    await service.dismissProposal('INC-412', 'acc-tomasz', {
      proposalId: 'fp-1',
      idempotencyKey: key(),
    });
    await expect(service.proposeFacts('INC-412', 'acc-maya', [share()])).resolves.toEqual({
      recorded: 1,
      refused: [],
    });
    expect(kinds()).toEqual([
      'impact_services',
      'fact_proposed',
      'fact_proposal_dismissed',
      'fact_proposed',
    ]);
    const view = await service.get('INC-412', 'acc-tomasz');
    expect(view.proposals?.map((p) => p.path)).toEqual(['incident.clientsAffectedPercent']);
  });

  it('keeps only the last of two proposals for the same fact in one call', async () => {
    const { service } = setup();
    await expect(
      service.proposeFacts('INC-412', 'acc-maya', [
        downtime(),
        downtime({ value: 4, quote: 'the schemes now expect 4 hours', commentId: '10044' }),
      ]),
    ).resolves.toEqual({
      recorded: 1,
      refused: [
        {
          factPath: 'incident.downtimeHours',
          reason: expect.stringMatching(/^A later proposal in this call is for the same fact/),
        },
      ],
    });
    const view = await service.get('INC-412', 'acc-tomasz');
    expect(view.proposals?.map((p) => p.value)).toEqual([4]);
  });

  it('lets a newer proposal for the same fact replace the waiting one', async () => {
    const { service } = setup();
    await service.proposeFacts('INC-412', 'acc-maya', [downtime()]);
    await service.proposeFacts('INC-412', 'acc-maya', [
      share(),
      downtime({ value: 4, quote: 'the schemes now expect 4 hours', commentId: '10044' }),
    ]);
    const view = await service.get('INC-412', 'acc-tomasz');
    expect(view.proposals?.map((p) => [p.id, p.path, p.value])).toEqual([
      ['fp-3', 'incident.downtimeHours', 4],
      ['fp-2', 'incident.clientsAffectedPercent', 18],
    ]);
  });
});

describe('A quote that does not state the value (ADR-49)', () => {
  it('refuses a number the quote does not say, or a quote of one word, and records nothing', async () => {
    const { service, kinds } = setup();
    const answer = await service.proposeFacts('INC-412', 'acc-maya', [
      share({ value: 40 }),
      share({ quote: '18%' }),
    ]);
    expect(answer).toEqual({
      recorded: 0,
      refused: [
        {
          factPath: 'incident.clientsAffectedPercent',
          reason: expect.stringMatching(/^The quote does not state this value/),
        },
        {
          factPath: 'incident.clientsAffectedPercent',
          reason: expect.stringMatching(/^The quote does not state this value/),
        },
      ],
    });
    expect(kinds()).not.toContain('fact_proposed');
  });

  it('takes a root cause only in words the quote contains (ADR-54)', async () => {
    const { service } = setup();
    const cause = (value: string) =>
      share({
        factPath: 'incident.apparentRootCause',
        entityId: null,
        value,
        quote: 'Card authorisations are failing',
      });
    const answer = await service.proposeFacts('INC-412', 'acc-maya', [
      cause('PRB-12'),
      cause(' card  AUTHORISATIONS are failing'),
    ]);
    expect(answer).toEqual({
      recorded: 1,
      refused: [
        {
          factPath: 'incident.apparentRootCause',
          reason: expect.stringMatching(/^The quote does not state this value/),
        },
      ],
    });
  });
});

describe('Accepting and dismissing a fact proposal', () => {
  it('closes a proposal when its fact is recorded with it, as confirmed by that person', async () => {
    const { service, incidents } = setup();
    await service.proposeFacts('INC-412', 'acc-maya', [share()]);
    const view = await service.recordFact(
      'INC-412',
      'acc-tomasz',
      record('incident.clientsAffectedPercent', 18, 'fp-1'),
    );
    expect(view.proposals).toEqual([]);
    const accepted = view.facts.find((f) => f.path === 'incident.clientsAffectedPercent');
    expect(accepted?.value).toBe(18);
    expect(accepted?.source).toMatchObject({
      kind: 'entered',
      by: 'acc-tomasz',
      proposal: { by: 'acc-maya', at: NOW },
    });
    expect(incidents.applied.at(-1)?.change).toMatchObject({
      kind: 'fact',
      fact: { proposalId: 'fp-1', by: 'acc-tomasz' },
    });
  });

  it('records the acceptance even when a person already entered the same value', async () => {
    const { service, kinds } = setup();
    await service.recordFact(
      'INC-412',
      'acc-tomasz',
      record('incident.clientsAffectedPercent', 18),
    );
    await service.proposeFacts('INC-412', 'acc-maya', [share()]);
    const view = await service.recordFact(
      'INC-412',
      'acc-tomasz',
      record('incident.clientsAffectedPercent', 18, 'fp-1'),
    );
    expect(view.proposals).toEqual([]);
    expect(kinds().filter((kind) => kind === 'fact')).toHaveLength(2);
  });

  it('refuses to accept another value, another fact, or a proposal no longer waiting', async () => {
    const { service } = setup();
    await service.proposeFacts('INC-412', 'acc-maya', [share()]);
    await expect(
      service.recordFact(
        'INC-412',
        'acc-tomasz',
        record('incident.clientsAffectedPercent', 19, 'fp-1'),
      ),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      service.recordFact('INC-412', 'acc-tomasz', record('incident.downtimeHours', 18, 'fp-1')),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      service.recordFact(
        'INC-412',
        'acc-tomasz',
        record('incident.clientsAffectedPercent', 18, 'fp-9'),
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('dismisses a waiting proposal once, as evidence, without changing any fact', async () => {
    const { service, kinds } = setup();
    await service.proposeFacts('INC-412', 'acc-maya', [share()]);
    const view = await service.dismissProposal('INC-412', 'acc-tomasz', {
      proposalId: 'fp-1',
      idempotencyKey: key(),
    });
    expect(view.proposals).toEqual([]);
    expect(kinds()).toEqual(['impact_services', 'fact_proposed', 'fact_proposal_dismissed']);
    await expect(
      service.dismissProposal('INC-412', 'acc-tomasz', {
        proposalId: 'fp-1',
        idempotencyKey: key(),
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('lets only someone who may enter facts dismiss one', async () => {
    const { service } = setup({ access: VIEWER });
    await expect(
      service.dismissProposal('INC-412', 'acc-tomasz', {
        proposalId: 'fp-1',
        idempotencyKey: key(),
      }),
    ).rejects.toBeInstanceOf(PermissionError);
  });
});
