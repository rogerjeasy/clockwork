import { readFileSync, writeFileSync } from 'node:fs';
import { contracts } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import { isMap, isSeq, parseDocument } from 'yaml';
import { actionInputs } from '../platform/actionInputs';
import { AGENT_ACTIONS } from './agentActions';

// The Rovo actions, MCP tools and Jira Automation actions in manifest.yml are
// generated from the catalogue and the contracts' zod schemas (ADR-37, ADR-46).
// `npm run manifest:actions` rewrites them; this test fails when the manifest
// drifts from either.

const MANIFEST = new URL('../../manifest.yml', import.meta.url);
const SKILL = new URL('../../skills/regulatory-incident-clocks/SKILL.md', import.meta.url);
// Automation fills an action's inputs from this form (ADR-46): the pages
// resource renders it when Automation opens the action's configuration.
const AUTOMATION_CONFIG = { resource: 'ui-pages' };

const actionModules = () =>
  AGENT_ACTIONS.map((action) => ({
    key: action.key,
    name: action.name,
    function: action.fn,
    actionVerb: action.verb,
    description: action.description,
    ...('automation' in action && { config: AUTOMATION_CONFIG }),
    inputs: actionInputs(contracts[action.contract].input),
  }));

const functionModules = () =>
  AGENT_ACTIONS.map((action) => ({
    key: action.fn,
    handler: `handlers/agent.${action.handler}`,
  }));

const keys: readonly string[] = AGENT_ACTIONS.map((action) => action.key);
const forRules: readonly string[] = AGENT_ACTIONS.filter((a) => 'automation' in a).map(
  (a) => a.key,
);
const forAgent = keys.filter((key) => !forRules.includes(key));
const isAgentAction = (key: unknown) => keys.includes(String(key));
const isAgentFunction = (key: unknown) => String(key).startsWith('agent-');
const keyOf = (item: unknown) => (isMap(item) ? item.get('key') : undefined);

/** Replaces the generated items of one module list, keeping every other item where it is. */
function regenerate(
  doc: ReturnType<typeof parseDocument>,
  module: 'action' | 'function',
  generated: (key: unknown) => boolean,
  items: readonly object[],
): void {
  const existing = doc.getIn(['modules', module]);
  const kept = isSeq(existing) ? existing.items.filter((item) => !generated(keyOf(item))) : [];
  doc.setIn(['modules', module], doc.createNode([...kept, ...items]));
}

/** Rewrites the generated parts of the manifest, keeping every comment and every other module. */
function update(): void {
  const doc = parseDocument(readFileSync(MANIFEST, 'utf8'));
  regenerate(doc, 'action', isAgentAction, actionModules());
  regenerate(doc, 'function', isAgentFunction, functionModules());
  writeFileSync(MANIFEST, doc.toString({ lineWidth: 0 }));
}

if (process.env['UPDATE_MANIFEST'] === '1') update();

interface Manifest {
  readonly modules: {
    readonly action: readonly { readonly key: string }[];
    readonly function: readonly { readonly key: string; readonly handler: string }[];
    readonly 'rovo:agent': readonly { readonly actions: readonly string[] }[];
    readonly 'rovo:mcp': readonly { readonly tools: readonly string[] }[];
    readonly 'automation:actionProvider': readonly { readonly actions: readonly string[] }[];
    readonly 'rovo:skill': readonly {
      readonly dependencies: { readonly tools: readonly string[] };
    }[];
  };
}

const manifest = parseDocument(readFileSync(MANIFEST, 'utf8')).toJS() as Manifest;

describe('manifest.yml agent and automation modules (F8, F9, ADR-46)', () => {
  it('declares every action as the catalogue and its contract say', () => {
    // Actions outside the agent's catalogue are written by hand and left alone.
    const generated = manifest.modules.action.filter((action) => isAgentAction(action.key));
    expect(generated).toEqual(actionModules());
  });

  it('keeps every action and input description within Forge’s 255 characters', () => {
    // A longer one fails forge lint and drops the whole action from the manifest's schema.
    const long = actionModules().flatMap((action) => [
      ...(action.description.length > 255 ? [action.key] : []),
      ...Object.entries(action.inputs).flatMap(([name, input]) =>
        input.description.length > 255 ? [`${action.key}.${name}`] : [],
      ),
    ]);
    expect(long).toEqual([]);
  });

  it('runs each action in its own function, whose handler exists', async () => {
    const agent: Record<string, unknown> = await import('./agent');
    const declared = manifest.modules.function.filter((fn) => isAgentFunction(fn.key));
    expect(declared).toEqual(functionModules());
    for (const action of AGENT_ACTIONS) expect(typeof agent[action.handler]).toBe('function');
  });

  it('gives the agent every action but the rules’, and the MCP server the read and draft tools', () => {
    const [agent] = manifest.modules['rovo:agent'];
    const [mcp] = manifest.modules['rovo:mcp'];
    expect(agent?.actions).toEqual(forAgent);
    expect(mcp?.tools).toEqual(AGENT_ACTIONS.filter((a) => a.mcp).map((a) => a.key));
    expect(mcp?.tools).not.toContain('cw-evidence-pack');
    expect(mcp?.tools).not.toContain('cw-post-brief');
  });

  it('offers Jira Automation exactly the rules’ actions (ADR-46)', () => {
    const providers = manifest.modules['automation:actionProvider'];
    expect(providers.flatMap((provider) => provider.actions)).toEqual(forRules);
    expect(forRules).toEqual(['cw-post-brief-rule']);
  });

  it('lets the skill use only declared actions, each allowed in SKILL.md', () => {
    const [skill] = manifest.modules['rovo:skill'];
    const tools = skill?.dependencies.tools ?? [];
    expect(tools.length).toBeGreaterThan(0);
    for (const tool of tools) expect(forAgent).toContain(tool);
    const allowed = /^allowed-tools:\s*(.+)$/m.exec(readFileSync(SKILL, 'utf8'))?.[1] ?? '';
    expect(allowed.split(/\s+/).toSorted()).toEqual([...tools].toSorted());
  });
});
