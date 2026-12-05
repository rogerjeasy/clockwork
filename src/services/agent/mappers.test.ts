import type { BoardObligation, ImpactView } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import { BUILTIN_REGIMES } from '../../domain/rules/builtin';
import { agentSetup } from '../../testing/agentFixtures';
import { DORA, ISSUE, NOW } from '../../testing/draftFixtures';
import { classificationNextAction, factLabel } from './classification';
import { impactFacts, impactNextAction } from './impact';
import { changeFacts, draftNextAction, resolveNotice } from './notices';
import { agentObligation, boardNaming, obligationsNextAction } from './obligations';
import { createPresenter, valueText } from './present';
import { clockInWords, findRegime } from './regime';

const TOMASZ = 'acc-tomasz';
const presenter = () =>
  createPresenter(
    { timeZone: () => Promise.resolve('UTC'), siteUrl: () => Promise.resolve(null) },
    NOW,
  );

async function board() {
  const { clocks } = await agentSetup();
  const got = await clocks.getBoard(ISSUE.key, TOMASZ);
  const dora = got.obligations.find((o) => o.key === DORA);
  if (!dora) throw new Error('DORA initial notification missing from the board');
  return { board: got, dora, naming: boardNaming(got) };
}

describe('obligationsNextAction', () => {
  it('has nothing to do when every obligation is closed', async () => {
    const [p, { dora, naming }] = await Promise.all([presenter(), board()]);
    const filed: BoardObligation = { ...dora, state: 'submitted' };
    expect(obligationsNextAction(p, 'INC-412', [filed], BUILTIN_REGIMES, naming)).toMatchObject({
      action: expect.stringMatching(/^Nothing is open/),
      where: null,
    });
  });

  it('files an approved notice by its due time', async () => {
    const [p, { dora, naming }] = await Promise.all([presenter(), board()]);
    const approved: BoardObligation = {
      ...dora,
      approval: { version: 2, approved: [{ role: 'legal', by: TOMASZ, at: NOW }] },
    };
    expect(obligationsNextAction(p, 'INC-412', [approved], BUILTIN_REGIMES, naming)).toEqual({
      action:
        'File the DORA · Initial notification with Central Bank of Ireland by 2026-11-14 05:44 UTC, then record the submission',
      owner: 'Compliance Owner',
      where: 'Jira › INC-412 › Clockwork panel › Clocks tab',
    });
  });

  it('names an obligation without an owner role by its person, or no one', async () => {
    const [p, { dora, naming }] = await Promise.all([presenter(), board()]);
    const unowned: BoardObligation = { ...dora, ownerRole: null, ownerAccount: TOMASZ };
    expect(agentObligation(p, 'INC-412', unowned, naming).owner).toBe('Tomasz Nowak');
    expect(
      agentObligation(p, 'INC-412', { ...unowned, ownerAccount: null }, naming).owner,
    ).toBeNull();
  });
});

describe('draftNextAction', () => {
  it('asks for the decision first, and for a save once nothing is missing', async () => {
    const [p, { dora, naming }] = await Promise.all([presenter(), board()]);
    const facts = {
      obligation: { id: 'x', title: 't', counterpart: 'c', due: null },
      form: { name: 'f', report: 'r', citation: 'c' },
      saved: null,
      approval: { status: 'awaiting' as const, required: [], given: [] },
      fields: [],
      missingRequired: [],
      open: 'there',
    };
    const undecided = { ...dora, awaitingDecision: true };
    expect(draftNextAction(p, 'INC-412', facts, undecided, BUILTIN_REGIMES, naming).where).toBe(
      'Jira › INC-412 › Clockwork panel › Classify tab',
    );
    expect(draftNextAction(p, 'INC-412', facts, dora, BUILTIN_REGIMES, naming).action).toBe(
      'Review the DORA · Initial notification, save it and request approval',
    );
  });
});

describe('resolveNotice', () => {
  it('matches a notice by its label as well as its kind', async () => {
    const { board: got } = await board();
    expect(
      resolveNotice('INC-412', got.obligations, { kind: 'Early warning' }, BUILTIN_REGIMES).key,
    ).toBe('northwind-digital:eu-nis2:early_warning');
  });
});

describe('classificationNextAction', () => {
  it('asks the deciders to confirm once every test has its facts', async () => {
    const { classification } = await agentSetup();
    const view = await classification.get(ISSUE.key, TOMASZ);
    const complete = {
      ...view,
      regimes: view.regimes.map((r) => ({
        ...r,
        assessments: r.assessments.map((a) => ({ ...a, missingFacts: [] })),
      })),
    };
    expect(classificationNextAction(complete)).toMatchObject({
      action: 'Confirm or reject the NIS2 classification for Northwind Digital Services Ltd',
      owner: 'Compliance Owner or Legal Approver',
    });
    const decided = {
      ...complete,
      regimes: complete.regimes.map((r) => ({ ...r, decision: view.regimes[0]?.decision ?? null })),
    };
    expect(classificationNextAction(decided).action).toBe(
      'Every regime is decided: work through the notices the decisions started',
    );
  });

  it('names a fact outside the vocabulary by its path', () => {
    expect(factLabel('entity.country')).toBe('entity.country');
  });
});

describe('impact', () => {
  it('describes every gap, and asks for the affected services first', async () => {
    const [p, { impact }] = await Promise.all([presenter(), agentSetup()]);
    const view = await impact.get(ISSUE.key, TOMASZ);
    const stated = view.impact;
    if (!stated) throw new Error('the demo incident has an impact');
    const gapped: ImpactView = {
      ...view,
      impact: {
        ...stated,
        recorded: null,
        gaps: [
          { kind: 'no_services_recorded' },
          { kind: 'unknown_service', serviceId: 'old', name: 'old-gateway' },
          { kind: 'unknown_entity', serviceId: 'card-vault', entityId: 'gone' },
          { kind: 'customer_country_unknown', customerKeys: ['a'] },
          { kind: 'organization_not_in_catalogue', customerKeys: ['a', 'b'] },
          { kind: 'organizations_unreadable' },
          {
            kind: 'regulator_missing',
            entityId: 'northwind-payments',
            regimeId: 'eu-dora',
            regulator: 'dora',
          },
        ],
      },
    };
    expect(impactFacts(p, gapped).gaps).toEqual([
      'No affected services are recorded, so every legal entity is evaluated.',
      'The recorded service "old-gateway" is no longer in the catalogue.',
      'Service "card-vault" names legal entity "gone", which the profile lacks.',
      '1 customer has no country recorded.',
      '2 organisations named on the incident are not in Clockwork’s catalogue.',
      'The incident’s Organizations field could not be read.',
      'No regulator "dora" is named for Northwind Payments Ltd in the entity profile.',
    ]);
    expect(impactFacts(p, gapped).recorded).toBeNull();
    expect(impactNextAction(gapped)).toMatchObject({
      action: 'Record the services this incident affects',
      where: 'Jira › INC-412 › Clockwork panel › Impact tab',
    });
  });
});

describe('clockInWords', () => {
  const nis2 = findRegime(BUILTIN_REGIMES, 'eu-nis2');
  const [notice] = nis2?.obligations ?? [];
  const [clock] = notice?.clocks ?? [];

  it('writes each part of a clock rule', () => {
    if (!nis2 || !clock) throw new Error('NIS2 has an early warning clock');
    const words = clockInWords(nis2, {
      ...clock,
      label: undefined,
      duration: { amount: 1, unit: 'business_days', calendar: 'ie-public' },
      due_time_of_day: '17:00',
      mode: 'soft',
      pausable: true,
      citation: 'unknown-citation',
    });
    expect(words).toBe(
      '1 business day from awareness of the incident, skipping Irish public holidays, due at 17:00 local time; a target, not a statutory deadline; may be paused (unknown-citation)',
    );
  });

  it('names an anchor notice the regime lacks by its kind', () => {
    if (!nis2 || !clock) throw new Error('NIS2 has an early warning clock');
    expect(
      clockInWords(nis2, { ...clock, anchor: { event: 'submission', of: 'other' } }),
    ).toContain('from the filing of the other');
  });
});

describe('valueText', () => {
  it('writes booleans, lists by their labels, and cuts long text', () => {
    expect(valueText(true)).toBe('Yes');
    expect(valueText(false)).toBe('No');
    expect(valueText([])).toBeNull();
    expect(valueText(['a', 'b'], [{ code: 'a', label: 'Alpha' }])).toBe('Alpha, b');
    expect(valueText('x'.repeat(2100))).toHaveLength(2001);
  });
});

describe('changeFacts', () => {
  it('writes a changed instant as people read it', async () => {
    const [p, { dora }] = await Promise.all([presenter(), board()]);
    const facts = changeFacts(
      p,
      'INC-412',
      {
        since: null,
        currentVersion: 1,
        changes: [
          {
            fieldId: '3.1',
            label: 'Date and time of detection',
            type: 'datetime',
            choices: [],
            before: '2026-11-14T01:12:00.000Z',
            after: '2026-11-14T01:02:00.000Z',
          },
        ],
        moved: [],
      },
      dora,
    );
    expect(facts.changes).toEqual([
      {
        field: 'Date and time of detection',
        before: '2026-11-14 01:12 UTC',
        after: '2026-11-14 01:02 UTC',
      },
    ]);
  });
});
