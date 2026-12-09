import { describe, expect, it } from 'vitest';
import { contracts } from './all';
import { uiContracts } from './registry';
import { agentObligationId, parseAgentObligationId } from './v1/agent';

const ID = 'INC-412/northwind-payments:eu-dora:initial';

describe('agent obligation ids', () => {
  it('carries the incident key with the obligation key, which is unique per incident only', () => {
    expect(agentObligationId('INC-412', 'northwind-payments:eu-dora:initial')).toBe(ID);
    expect(parseAgentObligationId(ID)).toEqual({
      issueKey: 'INC-412',
      obligationKey: 'northwind-payments:eu-dora:initial',
    });
  });

  it('reads a key as a model may type it, and refuses what is not an id', () => {
    expect(parseAgentObligationId('inc-412/manual:abc')?.issueKey).toBe('INC-412');
    expect(parseAgentObligationId('northwind-payments:eu-dora:initial')).toBeNull();
    expect(parseAgentObligationId('INC 412/northwind-payments:eu-dora:initial')).toBeNull();
    expect(parseAgentObligationId('INC-412/')).toBeNull();
  });
});

describe('v1.agent inputs', () => {
  it('normalise an incident key and refuse anything undeclared', () => {
    const input = contracts['v1.agent.classificationStatus'].input;
    expect(input.parse({ incidentKey: ' inc-412 ' })).toEqual({ incidentKey: 'INC-412' });
    expect(input.parse({})).toEqual({});
    expect(input.safeParse({ incidentKey: 'INC-412', accountId: 'acc-evil' }).success).toBe(false);
    expect(input.safeParse({ incidentKey: 'drop table' }).success).toBe(false);
  });

  it('name a notice by its id, or by the kind of notice', () => {
    const input = contracts['v1.agent.draftNotification'].input;
    expect(input.safeParse({ obligationId: ID }).success).toBe(true);
    expect(
      input.safeParse({ incidentKey: 'INC-412', kind: 'initial', regimeId: 'DORA' }).success,
    ).toBe(true);
    expect(input.safeParse({ incidentKey: 'INC-412' }).success).toBe(false);
    expect(input.safeParse({ obligationId: 'initial' }).success).toBe(false);
  });

  it('explain a regime named by id or short name', () => {
    const input = contracts['v1.agent.explainRegime'].input;
    expect(input.parse({ regimeId: ' DORA ' })).toEqual({ regimeId: 'DORA' });
    expect(input.safeParse({ regimeId: '' }).success).toBe(false);
  });
});

describe('v1.agent.postBrief (ADR-46)', () => {
  const { input, output } = contracts['v1.agent.postBrief'];
  const brief = {
    issueKey: 'INC-412',
    headline:
      'INC-412 owes 2 regulatory notifications; first due 2026-11-15 01:12 GMT (01:12 UTC).',
    nextAction: {
      action: 'Draft and save the DORA · Initial notification',
      owner: 'Compliance Owner',
      where: null,
    },
    note: 'A person takes every legal action.',
  };

  it('takes the incident, or none for the one in view, and nothing else', () => {
    expect(input.parse({ incidentKey: 'inc-412' })).toEqual({ incidentKey: 'INC-412' });
    expect(input.parse({})).toEqual({});
    expect(input.safeParse({ incidentKey: 'INC-412', source: 'automation' }).success).toBe(false);
  });

  it('says whether it posted, the comment, or why it did not', () => {
    expect(output.safeParse({ ...brief, posted: true, commentId: '10301' }).success).toBe(true);
    expect(output.safeParse({ ...brief, posted: false, reason: 'unchanged' }).success).toBe(true);
    expect(output.safeParse({ ...brief, posted: false, reason: 'later' }).success).toBe(false);
  });
});

describe('v1.agent.proposeFacts input (ADR-49)', () => {
  const input = contracts['v1.agent.proposeFacts'].input;
  const share = {
    factPath: 'incident.clientsAffectedPercent',
    entityId: 'northwind-payments',
    value: 18,
    quote: '18% of our clients cannot take card payments',
    source: 'description',
  };

  it('reads the proposals from JSON text, an omitted entity as none', () => {
    const incidentFact = {
      factPath: share.factPath,
      value: share.value,
      quote: share.quote,
      source: share.source,
    };
    expect(input.parse({ proposals: JSON.stringify([share, incidentFact]) })).toEqual({
      proposals: [share, { ...incidentFact, entityId: null }],
    });
  });

  it('refuses text that is not JSON, an empty list, more than 12, and undeclared keys', () => {
    const refused = (proposals: string) => !input.safeParse({ proposals }).success;
    expect(refused('[{"factPath":')).toBe(true);
    expect(refused('[]')).toBe(true);
    expect(refused(JSON.stringify(Array<typeof share>(13).fill(share)))).toBe(true);
    expect(refused(JSON.stringify([{ ...share, by: 'acc-evil' }]))).toBe(true);
    expect(refused(JSON.stringify([{ ...share, quote: 'x'.repeat(501) }]))).toBe(true);
  });
});

describe('the UI contract map', () => {
  it('holds every callable but the Rovo and MCP ones, which no surface invokes', () => {
    const all = Object.keys(contracts);
    const ui = Object.keys(uiContracts);
    expect(ui.some((key) => key.startsWith('v1.agent.'))).toBe(false);
    expect(all.filter((key) => !ui.includes(key)).every((key) => key.startsWith('v1.agent.'))).toBe(
      true,
    );
    expect(all.length).toBeGreaterThan(ui.length);
  });
});
