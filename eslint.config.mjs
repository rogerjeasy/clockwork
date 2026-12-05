// One ESLint config for the whole repository. The import bans below are the
// enforced form of docs/standards/engineering.md ("Layering"); change them only
// together with that document. config/eslint-rules.test.ts proves each ban fires.
//
// In flat config a later `no-restricted-imports` entry replaces earlier ones for
// the files it matches, so every file group below gets one complete ban list,
// built from the shared groups instead of relying on merging.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import designSystem from '@atlaskit/eslint-plugin-design-system';
import uiStyling from '@atlaskit/eslint-plugin-ui-styling-standard';
import globals from 'globals';

const NO_PREVIEW = {
  regex: '^@clockwork/ui-preview(/|$)',
  message: 'Nothing imports the preview harness.',
};
const NO_LUXON = {
  regex: '^luxon$',
  message: 'Use @clockwork/shared/time; it is the only module that wraps Luxon.',
};
const NO_FORGE_BACKEND = {
  regex: '^@forge/(?!bridge$)',
  message: 'Only adapters, platform and handlers may use Forge backend APIs.',
};
const NO_UI = {
  regex: '^@clockwork/ui-',
  message: 'Backend and shared code never import UI packages.',
};
const NO_BACKEND_SOURCE = {
  regex: '(^|/)src/(domain|services|ports|adapters|platform|composition|handlers)(/|$)',
  message: 'Packages never import backend code from src/.',
};
const SHARED_DEPS_ONLY = {
  regex: '^(@forge/|react(-dom)?$|@atlaskit/|@clockwork/)',
  message: '@clockwork/shared depends on nothing but zod and luxon.',
};
const NO_SERVER_FORGE = {
  regex: '^@forge/(api|resolver)$',
  message: 'UI code cannot use backend Forge APIs.',
};
const NO_BRIDGE = {
  regex: '^@forge/bridge$',
  message:
    'Use usePlatform() from @clockwork/ui-shared; only ui-shared/src/platform talks to @forge/bridge.',
};
const layer = (name) => ({
  regex: `(^|/)${name}(/|$)`,
  message: `This layer must not import ${name}/ (see engineering.md, Layering).`,
});
// Errors and the logger are cross-cutting; the rest of platform/ (defineHandler, context) is for handlers only.
const PLATFORM_INTERNALS = {
  regex: '(^|/)platform(/(?!(errors|logger)$)|$)',
  message: 'Only platform/errors and platform/logger may be imported outside handlers.',
};

const BACKEND = [NO_PREVIEW, NO_LUXON, NO_UI];
const UI = [NO_PREVIEW, NO_LUXON, NO_BACKEND_SOURCE, NO_SERVER_FORGE];

/** One complete no-restricted-imports configuration for a file group. */
const bans = (...patterns) => ({ 'no-restricted-imports': ['error', { patterns }] });

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      '**/playwright-report/**',
      '**/test-results/**',
      'docs/superpowers/**',
      '.forge/**',
      '.claude/worktrees/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
      globals: { ...globals.node },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-import-type-side-effects': 'error',
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      eqeqeq: ['error', 'always'],
      'no-console': 'error',
      ...bans(NO_PREVIEW, NO_LUXON),
    },
  },
  { files: ['**/*.{js,mjs}'], ...tseslint.configs.disableTypeChecked },

  // Backend layers.
  { files: ['src/**'], rules: bans(...BACKEND) },
  {
    files: ['src/domain/**'],
    rules: bans(
      ...BACKEND,
      NO_FORGE_BACKEND,
      layer('services'),
      layer('ports'),
      layer('adapters'),
      layer('platform'),
      layer('handlers'),
      layer('composition'),
    ),
  },
  {
    files: ['src/ports/**'],
    rules: bans(
      ...BACKEND,
      NO_FORGE_BACKEND,
      layer('services'),
      layer('adapters'),
      layer('handlers'),
      layer('composition'),
      PLATFORM_INTERNALS,
    ),
  },
  {
    files: ['src/services/**'],
    rules: bans(
      ...BACKEND,
      NO_FORGE_BACKEND,
      layer('adapters'),
      layer('handlers'),
      layer('composition'),
      PLATFORM_INTERNALS,
    ),
  },
  {
    files: ['src/adapters/**'],
    rules: bans(
      ...BACKEND,
      layer('services'),
      layer('handlers'),
      layer('composition'),
      PLATFORM_INTERNALS,
    ),
  },
  {
    files: ['src/platform/**'],
    rules: bans(
      ...BACKEND,
      layer('services'),
      layer('adapters'),
      layer('handlers'),
      layer('composition'),
    ),
  },
  // Build scripts report to the terminal.
  { files: ['scripts/**'], rules: { 'no-console': 'off' } },
  // The structured logger is the only code allowed to write to the console.
  { files: ['src/platform/logger.ts'], rules: { 'no-console': 'off' } },

  // Shared contracts: no runtime, framework or UI dependencies; Luxon only inside time/.
  {
    files: ['packages/shared/**'],
    rules: bans(NO_PREVIEW, NO_LUXON, NO_BACKEND_SOURCE, SHARED_DEPS_ONLY),
  },
  {
    files: ['packages/shared/src/time/**'],
    rules: bans(NO_PREVIEW, NO_BACKEND_SOURCE, SHARED_DEPS_ONLY),
  },

  // UI packages.
  {
    files: ['packages/ui-*/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      ...bans(...UI, NO_BRIDGE),
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXAttribute[name.name='style']",
          message: 'No style props. Use cssMap from @atlaskit/css with design tokens.',
        },
        {
          selector: "CallExpression[callee.name=/^(cssMap|css)$/] Property[key.name='zIndex']",
          message:
            'No ad-hoc z-index. Atlaskit layering (Popup, Modal, Tooltip) owns stacking order.',
        },
      ],
    },
  },
  // Atlassian's design-system and styling-standard rules. The styling config ships its own
  // copy of the design-system plugin, so both are merged onto the directly installed one.
  {
    files: ['packages/ui-*/**/*.{ts,tsx}'],
    ignores: ['**/*.test.{ts,tsx}', '**/e2e/**', '**/*.config.ts'],
    plugins: {
      '@atlaskit/design-system': designSystem,
      '@atlaskit/ui-styling-standard':
        uiStyling.configs['flat/recommended'].plugins['@atlaskit/ui-styling-standard'],
    },
    rules: {
      ...designSystem.configs['recommended/flat'].rules,
      ...uiStyling.configs['flat/recommended'].rules,
    },
  },
  // The platform boundary is the one place allowed to talk to @forge/bridge.
  { files: ['packages/ui-shared/src/platform/**'], rules: bans(...UI) },

  // Tests: non-null assertions on fixtures they control, asymmetric matchers (typed any),
  // and passing vi.fn() methods to expect() are idiomatic vitest.
  {
    files: ['**/*.test.{ts,tsx}', '**/e2e/**'],
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/unbound-method': 'off',
    },
  },
);
