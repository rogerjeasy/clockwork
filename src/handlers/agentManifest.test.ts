import { readFileSync, writeFileSync } from 'node:fs';
import { contracts } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import { isMap, isSeq, parseDocument } from 'yaml';
import { actionInputs } from '../platform/actionInputs';
import { AGENT_ACTIONS } from './agentActions';

// The Rovo actions and MCP tools in manifest.yml are generated from the
// catalogue and the contracts' zod schemas (ADR-37). `npm run manifest:actions`
// rewrites them; this test fails when the manifest drifts from either.

const MANIFEST = new URL('../../manifest.yml', import.meta.url);
const SKILL = new URL('../../skills/regulatory-incident-clocks/SKILL.md', import.meta.url);

const actionModules = () =>
  AGENT_ACTIONS.map((action) => ({
    key: action.key,
    name: action.name,
    function: action.fn,
    actionVerb: action.verb,
    description: action.description,
    inputs: actionInputs(contracts[action.contract].input),
  }));

const functionModules = () =>
  AGENT_ACTIONS.map((action) => ({
    key: action.fn,
    handler: `handlers/agent.${action.handler}`,
  }));

const isAgentFunction = (item: unknown) =>
  isMap(item) && String(item.get('key')).startsWith('agent-');

/** Rewrites the generated parts of the manifest, keeping every comment and every other module. */
function update(): void {
  const doc = parseDocument(readFileSync(MANIFEST, 'utf8'));
  doc.setIn(['modules', 'action'], doc.createNode(actionModules()));
  const functions = doc.getIn(['modules', 'function']);
  if (!isSeq(functions)) throw new Error('manifest.yml has no function modules');
  functions.items = [
    ...functions.items.filter((item) => !isAgentFunction(item)),
    ...functionModules().map((fn) => doc.createNode(fn)),
  ];
  writeFileSync(MANIFEST, doc.toString({ lineWidth: 0 }));
}

if (process.env['UPDATE_MANIFEST'] === '1') update();

interface Manifest {
  readonly modules: {
    readonly action: unknown;
    readonly function: readonly { readonly key: string; readonly handler: string }[];
    readonly 'rovo:agent': readonly { readonly actions: readonly string[] }[];
    readonly 'rovo:mcp': readonly { readonly tools: readonly string[] }[];
    readonly 'rovo:skill': readonly {
      readonly dependencies: { readonly tools: readonly string[] };
    }[];
  };
}

const manifest = parseDocument(readFileSync(MANIFEST, 'utf8')).toJS() as Manifest;
const keys = AGENT_ACTIONS.map((action) => action.key);

describe('manifest.yml agent modules (F8, F9)', () => {
  it('declares every action as the catalogue and its contract say', () => {
    expect(manifest.modules.action).toEqual(actionModules());
  });

  it('runs each action in its own function, whose handler exists', async () => {
    const agent: Record<string, unknown> = await import('./agent');
    const declared = manifest.modules.function.filter((fn) => fn.key.startsWith('agent-'));
    expect(declared).toEqual(functionModules());
    for (const action of AGENT_ACTIONS) expect(typeof agent[action.handler]).toBe('function');
  });

  it('gives the agent every action, and the MCP server the read and draft tools', () => {
    const [agent] = manifest.modules['rovo:agent'];
    const [mcp] = manifest.modules['rovo:mcp'];
    expect(agent?.actions).toEqual(keys);
    expect(mcp?.tools).toEqual(AGENT_ACTIONS.filter((a) => a.mcp).map((a) => a.key));
    expect(mcp?.tools).not.toContain('cw-evidence-pack');
  });

  it('lets the skill use only declared actions, each allowed in SKILL.md', () => {
    const [skill] = manifest.modules['rovo:skill'];
    const tools = skill?.dependencies.tools ?? [];
    expect(tools.length).toBeGreaterThan(0);
    for (const tool of tools) expect(keys).toContain(tool);
    const allowed = /^allowed-tools:\s*(.+)$/m.exec(readFileSync(SKILL, 'utf8'))?.[1] ?? '';
    expect(allowed.split(/\s+/).toSorted()).toEqual([...tools].toSorted());
  });
});
