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
