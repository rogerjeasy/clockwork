import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { FEATURE_GATES_SPECIFIER, noFeatureGates, STUBBED_GATE_METHODS } from './featureGates';

const ATLASKIT = fileURLToPath(new URL('../node_modules/@atlaskit', import.meta.url));

/** Every file under a directory, recursively. */
function filesIn(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesIn(path) : [path];
  });
}

/** Every `FeatureGates.<method>` called by an Atlaskit module that imports the client. */
function methodsCalled(): { readonly importers: string[]; readonly methods: string[] } {
  const importers = readdirSync(ATLASKIT)
    .map((pkg) => join(ATLASKIT, pkg, 'dist', 'esm'))
    .filter((dir) => statSync(dir, { throwIfNoEntry: false })?.isDirectory() === true)
    .flatMap(filesIn)
    .filter((file) => file.endsWith('.js'))
    .filter((file) => readFileSync(file, 'utf8').includes(`'${FEATURE_GATES_SPECIFIER}'`));
  const methods = importers.flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(/FeatureGates\.(\w+)/g)].map((m) => m[1] ?? ''),
  );
  return { importers, methods: [...new Set(methods)] };
}

async function stub() {
  const plugin = noFeatureGates();
  const id = plugin.resolveId(FEATURE_GATES_SPECIFIER);
  if (id === null) throw new Error('the client resolves to the stub');
  const code = plugin.load(id);
  if (code === null) throw new Error('the stub has code');
  const loaded = (await import(`data:text/javascript,${encodeURIComponent(code)}`)) as {
    default: Record<string, (...args: unknown[]) => unknown>;
  };
  return loaded.default;
}

describe('noFeatureGates (ADR-32)', () => {
  it('stubs every method any Atlaskit module calls on the client, so an upgrade cannot call one it lacks', () => {
    const { importers, methods } = methodsCalled();
    expect(importers.length).toBeGreaterThan(0);
    for (const method of methods) expect(STUBBED_GATE_METHODS).toContain(method);
  });

  it('resolves only the client’s feature-gates entry', () => {
    expect(noFeatureGates().resolveId('@atlaskit/feature-gate-js-client')).toBeNull();
  });

  it('answers as the client does when nothing initialises it', async () => {
    const gates = await stub();
    expect(gates['checkGate']?.('platform_any_gate')).toBe(false);
    expect(gates['initializeCompleted']?.()).toBe(false);
    expect(gates['getExperimentValue']?.('experiment', 'parameter', 'fallback')).toBe('fallback');
    const config = gates['getExperiment']?.('config') as {
      value: Record<string, unknown>;
      get: (parameter: string, fallback: unknown) => unknown;
    };
    expect(config.value).toEqual({});
    expect(config.get('parameter', 7)).toBe(7);
  });
});
