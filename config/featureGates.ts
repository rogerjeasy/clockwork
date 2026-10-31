/**
 * Atlaskit checks its rollout flags with `@atlaskit/feature-gate-js-client`,
 * a Statsig client of about 230 KB that nothing initialises inside a Forge
 * iframe. Uninitialised, it answers every gate `false`, is never initialised,
 * returns an experiment parameter's default and an empty config (after logging
 * a warning), so this module answers the same without shipping the client.
 * Only the `feature-gates` entry is replaced; the package root, which nothing
 * imports today, would show up in the bundle budget (ADR-32).
 */
export const FEATURE_GATES_SPECIFIER = '@atlaskit/feature-gate-js-client/feature-gates';

/** The methods the stub provides; a tooling test checks Atlaskit calls no others. */
export const STUBBED_GATE_METHODS = [
  'checkGate',
  'initializeCompleted',
  'getExperimentValue',
  'getExperiment',
] as const;

const STUB_ID = '\0clockwork-feature-gates';

const STUB_CODE = `export default {
  checkGate: () => false,
  initializeCompleted: () => false,
  getExperimentValue: (_experiment, _parameter, defaultValue) => defaultValue,
  getExperiment: () => ({ value: {}, get: (_parameter, defaultValue) => defaultValue }),
};
`;

/** A Vite plugin that resolves the feature-gate client to a stub where every gate is off. */
export function noFeatureGates() {
  return {
    name: 'clockwork-no-feature-gates',
    enforce: 'pre' as const,
    resolveId: (source: string): string | null =>
      source === FEATURE_GATES_SPECIFIER ? STUB_ID : null,
    load: (id: string): string | null => (id === STUB_ID ? STUB_CODE : null),
  };
}
