import { contracts, type ContractKey, type OutputOf } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import { NotFoundError, PermissionError, ValidationError } from '../../platform/errors';
import { agentSetup, EVIDENCE, SITE, TRACKED, UNRECORDED } from '../../testing/agentFixtures';
import { fakeIncidentText } from '../../testing/fakes';
import { DORA, DPO, ISSUE, completing, save } from '../../testing/draftFixtures';

const TOMASZ = 'acc-tomasz';
/** A real incident someone labelled as a drill: the label is only a search hint. */
const LABELLED = { ...ISSUE, labels: ['clockwork-drill'] };

/** Records the drill's start on the incident's own chain, as Drill Mode does (ADR-39). */
async function startDrill(
  incidents: Awaited<ReturnType<typeof agentSetup>>['deps']['incidents'],
  issue: { readonly id: string; readonly key: string; readonly createdAt: string },
) {
  await incidents.append({
    issueId: issue.id,
    issueKey: issue.key,
    expectedHead: (await incidents.load(issue.id)).head,
    idempotencyKey: `drill-start-${issue.id}`,
    requestHash: 'r',
    change: {
      kind: 'drill_started',
      drill: {
        id: `drill-${issue.id}`,
        scenario: 'dora-payments-outage',
        compression: 60,
        startedAt: issue.createdAt,
        stopsBy: '2026-11-14T06:00:00.000Z',
        entityIds: null,
        by: TOMASZ,
      },
    },
    actor: TOMASZ,
    at: issue.createdAt,
  });
}

const filing = (version: number, obligationKey = DORA) => ({
  kind: 'submission' as const,
  submission: {
    id: `s-${obligationKey}-${String(version)}`,
    obligationKey,
    submittedAt: '2026-11-14T04:00:00.000Z',
    recordedAt: '2026-11-14T04:01:00.000Z',
    recordedBy: TOMASZ,
    channel: 'portal' as const,
    reference: 'CBI-1',
    draft: { version, contentHash: 'h' },
  },
});

/** Every answer must pass the contract the handler validates it against. */
function valid<K extends ContractKey>(key: K, answer: OutputOf<K>): OutputOf<K> {
  contracts[key].output.parse(answer);
  return answer;
}

describe('AgentService.listObligations', () => {
  it('lists one incident’s obligations with times in both zones and the next step', async () => {
    const { agent } = await agentSetup();
    const answer = valid('v1.agent.listObligations', await agent.listObligations(TOMASZ, ISSUE));
    const dora = answer.incidents[0]?.obligations.find((o) => o.id === `INC-412/${DORA}`);
    expect(dora).toMatchObject({
      title: 'DORA · Initial notification',
      counterpart: 'Central Bank of Ireland',
      owner: 'Compliance Owner',
      due: {
        local: '2026-11-14 06:44 CET (05:44 UTC)',
        regulator: '2026-11-14 05:44 GMT (05:44 UTC)',
      },
    });
    expect(answer.incidents[0]?.incident.url).toBe(`${SITE}/browse/INC-412`);
    expect(answer.nextAction).toEqual({
      action: 'Confirm or reject the NIS2 classification for Northwind Digital Services Ltd',
      owner: 'Compliance Owner or Legal Approver',
      where: 'Jira › INC-412 › Clockwork panel › Classify tab',
    });
  });

  it('lists the open obligations across every incident the caller can see, real ones first', async () => {
    const drill = { ...TRACKED, id: '10099', key: 'INC-499' };
    const { agent, deps } = await agentSetup(undefined, { found: [drill, TRACKED] });
    await startDrill(deps.incidents, drill);
    const answer = valid('v1.agent.listObligations', await agent.listObligations(TOMASZ, null));
    expect(answer.scope).toBe('all_incidents');
    expect(answer.incidents.map((i) => [i.incident.key, i.incident.drill])).toEqual([
      ['INC-412', false],
      ['INC-499', true],
    ]);
    expect(answer.incidents[0]?.decisionsNeeded).toEqual(['NIS2', 'GDPR', 'UK GDPR', 'SEC']);
    expect(answer.truncated).toBe(false);
  });

  it('asks for the entity profile when there is none', async () => {
    const { agent } = await agentSetup(undefined, { profile: null });
    const one = await agent.listObligations(TOMASZ, ISSUE);
    const all = await agent.listObligations(TOMASZ, null);
    for (const answer of [one, all]) {
      expect(answer.profile).toBe('missing');
      expect(answer.nextAction?.where).toBe('Jira › Apps › Clockwork › Entity profile');
    }
  });

  it('says so when it cannot read the zone or the site, and answers in UTC', async () => {
    const { agent, deps } = await agentSetup(undefined, {
      viewer: {
        timeZone: () => Promise.resolve('Mars/Olympus'),
        siteUrl: () => Promise.reject(new Error('down')),
      },
    });
    await startDrill(deps.incidents, ISSUE);
    const answer = await agent.listObligations(TOMASZ, ISSUE);
    expect(answer.timeZone).toBe('UTC');
    expect(answer.incidents[0]?.incident).toMatchObject({ drill: true, url: null });
    expect(answer.notes[0]).toMatch(/^DRILL:/);
    expect(answer.notes).toEqual(
      expect.arrayContaining([
        'Jira gave no time zone for you or the site, so times are in UTC.',
        'Clockwork could not read the site’s address, so there are no links.',
      ]),
    );
  });
});

describe('without Browse users', () => {
  it('names people by role only, and says so', async () => {
    const ready = await agentSetup(undefined, { users: 'forbidden' });
    await ready.service.save('INC-412', TOMASZ, save());
    const listed = await ready.agent.listObligations(TOMASZ, ISSUE);
    expect(listed.notes).toContain('Names could not be read, so owners are shown by role only.');
    const status = await ready.agent.classificationStatus(TOMASZ, ISSUE);
    expect(status.regimes[0]?.decision?.by).toBe('someone whose name Jira did not give');
    const draft = await ready.agent.draftNotification(TOMASZ, ISSUE, { obligationKey: DORA });
    expect(draft.saved?.by).toBe('someone whose name Jira did not give');
  });
});

describe('AgentService.explainRegime', () => {
  it('explains a regime by its short name, with the incident’s standing', async () => {
    const { agent } = await agentSetup();
    const answer = valid(
      'v1.agent.explainRegime',
      await agent.explainRegime(TOMASZ, 'dora', ISSUE),
    );
    expect(answer.regime).toMatchObject({ id: 'eu-dora', shortName: 'DORA' });
    expect(answer.here.appliesTo).toEqual(['Northwind Payments Ltd']);
    expect(answer.notices[0]?.clocks[0]).toBe(
      '4 h from classification: 4 hours from the classification decision (CDR (EU) 2025/301 Art. 5(1)(a))',
    );
    expect(answer.notices[1]?.clocks[0]).toContain('from the filing of the Initial notification');
    expect(answer.incident?.standing?.decision).toMatchObject({
      outcome: 'Major ICT-related incident',
      by: 'Tomasz Nowak',
    });
    expect(answer.nextAction?.action).toBe(
      'The DORA decision is recorded: work through the notices it started',
    );
    expect(answer.disclaimer).toMatch(/^Guidance, not legal advice/);
  });

  it('names a notice’s party when it goes to people rather than a regulator', async () => {
    const { agent } = await agentSetup();
    const answer = await agent.explainRegime(TOMASZ, 'GDPR', null);
    expect(answer.notices.map((n) => n.counterpart)).toContain('Affected data subjects');
  });

  it('explains a regime without an incident, and says who decides it', async () => {
    const { agent } = await agentSetup();
    const answer = await agent.explainRegime(TOMASZ, 'us-sec-8k', null);
    expect(answer.incident).toBeNull();
    expect(answer.decision.whoDecides.length).toBeGreaterThan(0);
    expect(answer.nextAction?.where).toBe('Jira › Apps › Clockwork › Obligations');
  });

  it('answers for a regime the incident is not under, with what the incident needs next', async () => {
    const { agent } = await agentSetup(undefined, { profile: null });
    const answer = await agent.explainRegime(TOMASZ, 'NIS 2', ISSUE);
    expect(answer.regime.id).toBe('eu-nis2');
    expect(answer.incident?.standing).toBeNull();
    expect(answer.notes).toContain(
      'Clockwork has no entity profile yet, so no regime applies and no clock runs until one is set up.',
    );
  });

  it('names the regimes it knows when it does not know the one asked for', async () => {
    const { agent } = await agentSetup();
    await expect(agent.explainRegime(TOMASZ, 'HIPAA-9', null)).rejects.toThrow(
      /no regime "HIPAA-9".*DORA \(eu-dora\)/,
    );
  });
});

describe('AgentService.classificationStatus', () => {
  it('gives each regime’s standing and the facts still missing', async () => {
    const { agent } = await agentSetup();
    const answer = valid(
      'v1.agent.classificationStatus',
      await agent.classificationStatus(TOMASZ, ISSUE),
    );
    expect(answer.regimes.map((r) => [r.shortName, r.decision?.outcome ?? null])).toEqual([
      ['DORA', 'Major ICT-related incident'],
      ['NIS2', null],
      ['GDPR', expect.any(String)],
      ['UK GDPR', null],
      ['SEC', null],
    ]);
    expect(answer.facts.unknown.length).toBeGreaterThan(0);
    expect(answer.nextAction?.action).toMatch(/^Enter the missing facts: .*, and \d+ more$/);
  });

  it('lists the facts an agent may propose, never one Clockwork fills itself (ADR-49)', async () => {
    const { agent } = await agentSetup();
    const { proposable = [] } = (await agent.classificationStatus(TOMASZ, ISSUE)).facts;
    expect(proposable).toContainEqual({
      factPath: 'incident.clientsAffectedPercent',
      entityId: 'northwind-payments',
      label: 'Share of clients of the service affected',
      type: 'number',
      unit: 'percent',
      choices: null,
      recorded: false,
    });
    expect(proposable).toContainEqual(
      expect.objectContaining({
        factPath: 'incident.maliciousIntent',
        choices: ['none', 'suspected', 'confirmed'],
      }),
    );
    expect(proposable.map((f) => f.factPath)).not.toContain('incident.durationHours');
  });

  it('names the outcome a met test suggests', async () => {
    const { agent, record } = await agentSetup();
    await record({
      kind: 'fact',
      fact: {
        path: 'incident.downtimeHours',
        entityId: 'northwind-payments',
        entry: { kind: 'value', value: 3 },
        note: null,
        by: TOMASZ,
        at: '2026-11-14T04:30:00.000Z',
      },
    });
    const answer = await agent.classificationStatus(TOMASZ, ISSUE);
    expect(answer.regimes[0]?.assessments[0]?.suggestedOutcome).toBe('Major ICT-related incident');
  });

  it('asks for the profile when no regime applies', async () => {
    const { agent } = await agentSetup(undefined, { profile: null });
    const answer = await agent.classificationStatus(TOMASZ, ISSUE);
    expect(answer.regimes).toEqual([]);
    expect(answer.nextAction?.owner).toBe('A Jira admin, or a Compliance Owner');
  });
});

describe('AgentService.impactSummary', () => {
  it('summarises what the incident touches and whom it may oblige us to tell', async () => {
    const { agent } = await agentSetup();
    const answer = valid('v1.agent.impactSummary', await agent.impactSummary(TOMASZ, ISSUE));
    expect(answer.services.map((s) => s.name)).toEqual(['auth-gateway', 'card-vault']);
    expect(answer.recorded?.by).toBe('Tomasz Nowak');
    expect(answer.customers.total).toBe(12);
    expect(answer.contracts[0]).toMatchObject({ customer: 'Acme Ltd', hours: 24 });
    expect(answer.dataCategories).toContain('Cardholder data');
    expect(answer.nextAction?.where).toBe('Jira › INC-412 › Clockwork panel › Classify tab');
  });

  it('asks for the profile when there is none', async () => {
    const { agent } = await agentSetup(undefined, { profile: null });
    const answer = valid('v1.agent.impactSummary', await agent.impactSummary(TOMASZ, ISSUE));
    expect(answer).toMatchObject({ profile: false, services: [], gaps: [] });
  });
});

describe('AgentService.proposeText (F5.3)', () => {
  it('records a proposal only, names the field and flags a time before awareness', async () => {
    const { agent, incidents } = await agentSetup();
    const before = incidents.applied.length;
    const answer = valid(
      'v1.agent.proposeText',
      await agent.proposeText(
        TOMASZ,
        ISSUE,
        { obligationKey: DORA },
        {
          fieldId: '3.34',
          text: 'The first alert fired at 00:10 UTC. The change was rolled back.',
          basis: null,
        },
      ),
    );
    expect(incidents.applied).toHaveLength(before + 1);
    expect(answer.field.id).toBe('3.34');
    expect(answer.times).toEqual([expect.objectContaining({ beforeAwareness: true })]);
    expect(answer.notes).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^This recorded a proposal only/),
        expect.stringMatching(/before the awareness/),
      ]),
    );
    expect(answer.nextAction?.action).toMatch(/^Read the proposed words for/);
  });

  it('adds no awareness note when every time is after awareness', async () => {
    const { agent } = await agentSetup();
    const answer = await agent.proposeText(
      TOMASZ,
      ISSUE,
      { obligationKey: DORA },
      {
        fieldId: '3.34',
        text: 'Rolled back at 04:00 UTC.',
        basis: 'Comments',
      },
    );
    expect(answer.notes).toHaveLength(1);
  });
});

describe('AgentService.proposeFacts (ADR-49)', () => {
  const incidentText = fakeIncidentText('Update: 18% of our clients cannot take card payments.');
  const share = {
    factPath: 'incident.clientsAffectedPercent',
    entityId: 'northwind-payments',
    value: 18,
    quote: '18% of our clients cannot take card payments',
    source: 'description' as const,
  };

  it('records proposals only and says where a person accepts them', async () => {
    const { agent, incidents } = await agentSetup(undefined, { incidentText });
    const before = incidents.applied.length;
    const answer = valid(
      'v1.agent.proposeFacts',
      await agent.proposeFacts(TOMASZ, ISSUE, [share, { ...share, quote: '20% of our clients' }]),
    );
    expect(incidents.applied).toHaveLength(before + 1);
    expect(answer.recorded).toBe(1);
    expect(answer.refused).toHaveLength(1);
    expect(answer.next).toBe(
      `1 fact proposal now waits in Jira › ${ISSUE.key} › Clockwork panel › Classify tab: a person who may enter facts accepts or dismisses each. No fact, decision or clock changed.`,
    );
  });

  it('says nothing was recorded when every proposal is refused', async () => {
    const { agent } = await agentSetup(undefined, { incidentText });
    const answer = await agent.proposeFacts(TOMASZ, ISSUE, [{ ...share, value: 180 }]);
    expect(answer.recorded).toBe(0);
    expect(answer.next).toMatch(/^Nothing was recorded: 1 proposal was refused/);
  });
});

describe('AgentService.draftNotification', () => {
  it('prefills the notice with each field’s source and what is missing, and saves nothing', async () => {
    const { agent, incidents } = await agentSetup();
    const before = incidents.applied.length;
    const answer = valid(
      'v1.agent.draftNotification',
      await agent.draftNotification(TOMASZ, ISSUE, { kind: 'initial', regimeRef: 'DORA' }),
    );
    expect(incidents.applied).toHaveLength(before);
    expect(answer.obligation.id).toBe(`INC-412/${DORA}`);
    expect(answer.saved).toBeNull();
    expect(answer.fields.find((f) => f.label.startsWith('Name of the entity submitting'))).toEqual(
      expect.objectContaining({ value: 'Northwind Payments Ltd', sources: ['Legal entity'] }),
    );
    expect(answer.fields.find((f) => f.label.startsWith('Date and time of detection'))?.value).toBe(
      '2026-11-14 02:12 CET (01:12 UTC)',
    );
    expect(answer.missingRequired[0]?.supplyAt).toEqual(['the Drafts tab: a person types it']);
    expect(answer.nextAction?.action).toMatch(/^Fill \d+ required fields of the DORA/);
    expect(answer.notes).toContain('This answer saved nothing and changed nothing in Clockwork.');
  });

  it('asks for the saved notice’s approval once it is complete', async () => {
    const ready = await agentSetup();
    const first = await ready.service.save('INC-412', TOMASZ, save());
    await ready.service.save('INC-412', TOMASZ, save({ basedOn: 1, edits: completing(first) }));
    const answer = await ready.agent.draftNotification(TOMASZ, ISSUE, { obligationKey: DORA });
    expect(answer.saved).toMatchObject({ version: 2, by: 'Tomasz Nowak' });
    expect(answer.missingRequired).toEqual([]);
    expect(answer.nextAction?.action).toBe(
      'Get the DORA · Initial notification approved by the Legal Approver',
    );
  });

  it('gives no due time for a notice whose clock has not started', async () => {
    const { agent } = await agentSetup();
    const answer = await agent.draftNotification(TOMASZ, ISSUE, {
      kind: 'intermediate',
      regimeRef: 'eu-dora',
    });
    expect(answer.obligation).toMatchObject({ title: 'DORA · Intermediate report', due: null });
  });

  it('refuses the text of a notice the caller may not draft', async () => {
    const { agent } = await agentSetup(DPO);
    await expect(
      agent.draftNotification('acc-dpo', ISSUE, { obligationKey: DORA }),
    ).rejects.toBeInstanceOf(PermissionError);
  });

  it('refuses an ambiguous notice with each candidate’s id', async () => {
    const { agent } = await agentSetup();
    const asking = agent.draftNotification(TOMASZ, ISSUE, { kind: 'final' });
    await expect(asking).rejects.toBeInstanceOf(ValidationError);
    await expect(asking).rejects.toThrow(/INC-412\/northwind-payments:eu-dora:final/);
  });

  it('refuses a notice the incident does not owe', async () => {
    const { agent } = await agentSetup();
    await expect(
      agent.draftNotification(TOMASZ, ISSUE, { kind: 'quarterly' }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      agent.draftNotification(TOMASZ, ISSUE, { obligationKey: 'nobody:eu-dora:initial' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('AgentService.whatChanged', () => {
  it('has nothing to compare with before anything is filed', async () => {
    const { agent } = await agentSetup();
    const answer = valid(
      'v1.agent.whatChanged',
      await agent.whatChanged(TOMASZ, ISSUE, { obligationKey: DORA }),
    );
    expect(answer).toMatchObject({ since: null, currentVersion: null, changes: [] });
    expect(answer.nextAction?.action).toBe('Draft and save the DORA · Initial notification');
  });

  it('lists the field changes since the filed version, and facts that moved since the save', async () => {
    const ready = await agentSetup();
    const first = await ready.service.save('INC-412', TOMASZ, save());
    await ready.service.save('INC-412', TOMASZ, save({ basedOn: 1, edits: completing(first) }));
    await ready.record(filing(1));
    await ready.record({
      kind: 'fact',
      fact: {
        path: 'incident.clientsAffected',
        entityId: 'northwind-payments',
        entry: { kind: 'value', value: 4200 },
        note: null,
        by: TOMASZ,
        at: '2026-11-14T04:30:00.000Z',
      },
    });
    const answer = valid(
      'v1.agent.whatChanged',
      await ready.agent.whatChanged(TOMASZ, ISSUE, { obligationKey: DORA }),
    );
    expect(answer.since).toMatchObject({
      notice: 'DORA · Initial notification',
      version: 1,
      filed: { regulator: '2026-11-14 04:00 GMT (04:00 UTC)' },
    });
    expect(answer.changes.length).toBeGreaterThan(0);
    expect(answer.factsMoved).toContainEqual({
      field: 'Number of clients affected',
      saved: '11',
      now: '4200',
    });
    expect(answer.nextAction?.action).toMatch(/^Review what changed/);
  });
});

describe('AgentService.evidencePack', () => {
  it('reports the chain as verified now, the record and where to download the pack', async () => {
    const { agent } = await agentSetup();
    const answer = valid('v1.agent.evidencePack', await agent.evidencePack(TOMASZ, ISSUE));
    expect(answer.chain).toMatchObject({ status: 'valid', events: 3, brokenAt: null });
    expect(answer.record?.url).toBe(EVIDENCE.record?.url);
    expect(answer.pack).toEqual({
      canDownload: true,
      where: 'Jira › INC-412 › Clockwork panel › Evidence tab',
    });
  });

  it('says to stop relying on a broken chain, and tells the Jira admin', async () => {
    const { agent, evidence } = await agentSetup();
    evidence.verify.mockResolvedValueOnce({
      status: 'broken',
      events: 3,
      brokenAt: 2,
      reason: 'hash_mismatch',
      verifiedAt: '2026-11-14T04:50:00.000Z',
    });
    evidence.get.mockResolvedValueOnce({
      ...EVIDENCE,
      record: { status: 'pending', url: null, syncedAt: null },
    });
    const answer = valid('v1.agent.evidencePack', await agent.evidencePack(TOMASZ, ISSUE));
    expect(answer.chain).toMatchObject({
      brokenAt: 2,
      reason: 'An event no longer matches the hash it was stored with.',
      headHash: null,
    });
    expect(answer.record).toEqual({ status: 'pending', url: null, syncedAt: null });
    expect(answer.nextAction?.owner).toBe('Your Jira admin');
  });

  it('says nothing is recorded yet for an empty chain', async () => {
    const { agent, evidence } = await agentSetup();
    evidence.verify.mockResolvedValueOnce({
      status: 'empty',
      verifiedAt: '2026-11-14T04:50:00.000Z',
    });
    evidence.get.mockResolvedValueOnce(UNRECORDED);
    const answer = await agent.evidencePack(TOMASZ, ISSUE);
    expect(answer.record).toBeNull();
    expect(answer.chain.events).toBe(0);
    expect(answer.nextAction?.action).toMatch(/^Nothing is recorded yet/);
  });
});

describe('a drill is what the evidence says (ADR-39)', () => {
  it('marks every single-incident answer about a drill, from its chain', async () => {
    const { agent, deps } = await agentSetup();
    await startDrill(deps.incidents, ISSUE);
    const answers = [
      await agent.listObligations(TOMASZ, ISSUE),
      await agent.classificationStatus(TOMASZ, ISSUE),
      await agent.impactSummary(TOMASZ, ISSUE),
      await agent.evidencePack(TOMASZ, ISSUE),
      await agent.draftNotification(TOMASZ, ISSUE, { obligationKey: DORA }),
      await agent.whatChanged(TOMASZ, ISSUE, { obligationKey: DORA }),
    ];
    for (const answer of answers) expect(answer.notes[0]).toMatch(/^DRILL:/);
    const regime = await agent.explainRegime(TOMASZ, 'DORA', ISSUE);
    expect(regime.incident?.incident.drill).toBe(true);
    expect(regime.notes[0]).toMatch(/^DRILL:/);
  });

  it('never calls a real incident a drill because it carries the drill label', async () => {
    const { agent } = await agentSetup();
    const answers = [
      await agent.listObligations(TOMASZ, LABELLED),
      await agent.classificationStatus(TOMASZ, LABELLED),
      await agent.impactSummary(TOMASZ, LABELLED),
      await agent.evidencePack(TOMASZ, LABELLED),
      await agent.draftNotification(TOMASZ, LABELLED, { obligationKey: DORA }),
      await agent.whatChanged(TOMASZ, LABELLED, { obligationKey: DORA }),
    ];
    for (const answer of answers) {
      expect(answer.notes.some((note) => note.startsWith('DRILL:'))).toBe(false);
    }
    const regime = await agent.explainRegime(TOMASZ, 'DORA', LABELLED);
    expect(regime.incident?.incident.drill).toBe(false);
  });
});
