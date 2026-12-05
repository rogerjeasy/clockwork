import { ESLint } from 'eslint';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Proves the architecture bans in eslint.config.mjs actually fire. Snippets are
// linted at virtual paths, syntax-only, with only the two rules that carry bans.
const eslint = new ESLint({
  cwd: fileURLToPath(new URL('..', import.meta.url)),
  overrideConfig: { languageOptions: { parserOptions: { projectService: false, project: null } } },
  ruleFilter: ({ ruleId }) =>
    ruleId === 'no-restricted-imports' || ruleId === 'no-restricted-syntax',
});

async function violations(filePath: string, code: string): Promise<number> {
  const [result] = await eslint.lintText(code, { filePath });
  return result?.messages.filter((m) => m.ruleId !== null).length ?? 0;
}

const importOf = (source: string) => `import x from '${source}';\nexport default x;\n`;

type Case = readonly [file: string, source: string];

const BANNED: readonly Case[] = [
  // Pure domain.
  ['src/domain/clock.ts', '@forge/api'],
  ['src/domain/clock.ts', '../services/clocks/clockService'],
  ['src/domain/clock.ts', '../platform/errors'],
  ['src/domain/clock.ts', 'luxon'],
  // Services depend on ports, not adapters or Forge.
  ['src/services/x/svc.ts', '../../adapters/http'],
  ['src/services/x/svc.ts', '../../platform/defineHandler'],
  ['src/services/x/svc.ts', '@forge/api'],
  ['src/ports/jira.ts', '../adapters/http'],
  ['src/adapters/jira/a.ts', '../../services/clocks/clockService'],
  ['src/platform/p.ts', '../adapters/http'],
  // Only handlers compose the services.
  ['src/services/x/svc.ts', '../../composition/coreServices'],
  ['src/adapters/jira/a.ts', '../../composition/coreServices'],
  // Backend never imports UI; nothing imports the preview.
  ['src/handlers/panel.ts', '@clockwork/ui-shared'],
  ['src/handlers/panel.ts', '@clockwork/ui-preview'],
  ['src/services/x/svc.ts', '@clockwork/ui-panel'],
  // Shared depends on nothing internal or UI.
  ['packages/shared/src/schemas.ts', '../../../src/platform/errors'],
  ['packages/shared/src/schemas.ts', 'react'],
  ['packages/shared/src/schemas.ts', '@clockwork/ui-shared'],
  ['packages/shared/src/schemas.ts', '@forge/api'],
  ['packages/shared/src/schemas.ts', 'luxon'],
  // UI never imports backend code, backend Forge APIs or the bridge directly.
  ['packages/ui-panel/src/App.tsx', '../../../src/platform/errors'],
  ['packages/ui-panel/src/App.tsx', '@forge/bridge'],
  ['packages/ui-panel/src/App.tsx', '@forge/api'],
  ['packages/ui-panel/src/App.tsx', 'luxon'],
  ['packages/ui-panel/src/App.tsx', '@clockwork/ui-preview'],
  ['packages/ui-shared/src/platform/forgeBridgePlatform.ts', '@forge/resolver'],
];

const ALLOWED: readonly Case[] = [
  ['src/domain/clock.ts', '@clockwork/shared'],
  ['src/services/x/svc.ts', '../../platform/errors'],
  ['src/services/x/svc.ts', '../../ports/jira'],
  ['src/adapters/jira/a.ts', '@forge/api'],
  ['src/adapters/jira/a.ts', '../../platform/logger'],
  ['src/handlers/panel.ts', '../platform/defineHandler'],
  ['src/handlers/panel.ts', '@forge/resolver'],
  ['packages/shared/src/schemas.ts', 'zod'],
  ['packages/shared/src/time/time.ts', 'luxon'],
  ['packages/ui-panel/src/App.tsx', '@clockwork/ui-shared'],
  ['packages/ui-shared/src/platform/forgeBridgePlatform.ts', '@forge/bridge'],
  ['packages/ui-preview/src/scenarios.tsx', '@clockwork/ui-panel'],
];

describe('layering bans', () => {
  it.each(BANNED)('%s may not import %s', async (file, source) => {
    expect(await violations(file, importOf(source))).toBeGreaterThan(0);
  });

  it.each(ALLOWED)('%s may import %s', async (file, source) => {
    expect(await violations(file, importOf(source))).toBe(0);
  });
});

describe('UI styling bans', () => {
  it('rejects style props', async () => {
    expect(
      await violations(
        'packages/ui-panel/src/X.tsx',
        'export const X = () => <p style={{ margin: 0 }}>x</p>;\n',
      ),
    ).toBeGreaterThan(0);
  });

  it('rejects ad-hoc z-index in cssMap', async () => {
    const code =
      "import { cssMap } from '@atlaskit/css';\nexport const s = cssMap({ root: { zIndex: 999 } });\n";
    expect(await violations('packages/ui-shared/src/x.ts', code)).toBeGreaterThan(0);
  });
});
