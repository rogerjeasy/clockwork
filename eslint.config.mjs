// One ESLint config for the whole repository. The layering rules below are the
// enforced form of docs/standards/engineering.md ("Layering"); change them only
// together with that document.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import designSystem from '@atlaskit/eslint-plugin-design-system';
import uiStyling from '@atlaskit/eslint-plugin-ui-styling-standard';
import globals from 'globals';

const FORGE_BACKEND = {
  regex: '^@forge/(?!bridge$)',
  message: 'Only adapters, platform and handlers may use Forge backend APIs.',
};
const LUXON = {
  regex: '^luxon$',
  message: 'Use @clockwork/shared/time; it is the only module that wraps Luxon.',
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

/** Builds a no-restricted-imports rule from pattern groups. */
const restrict = (...patterns) => ['error', { patterns }];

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
      'no-restricted-imports': restrict(LUXON, {
        regex: '^@clockwork/ui-preview(/|$)',
        message: 'Nothing imports the preview harness.',
      }),
    },
  },
  { files: ['**/*.{js,mjs}'], ...tseslint.configs.disableTypeChecked },

  // Backend layers.
  {
    files: ['src/domain/**'],
    rules: {
      'no-restricted-imports': restrict(
        FORGE_BACKEND,
        LUXON,
        layer('services'),
        layer('ports'),
        layer('adapters'),
        layer('platform'),
        layer('handlers'),
      ),
    },
  },
  {
    files: ['src/ports/**'],
    rules: {
      'no-restricted-imports': restrict(
        FORGE_BACKEND,
        LUXON,
        layer('services'),
        layer('adapters'),
        layer('handlers'),
        PLATFORM_INTERNALS,
      ),
    },
  },
  {
    files: ['src/services/**'],
    rules: {
      'no-restricted-imports': restrict(
        FORGE_BACKEND,
        LUXON,
        layer('adapters'),
        layer('handlers'),
        PLATFORM_INTERNALS,
      ),
    },
  },
  {
    files: ['src/adapters/**'],
    rules: {
      'no-restricted-imports': restrict(
        LUXON,
        layer('services'),
        layer('handlers'),
        PLATFORM_INTERNALS,
      ),
    },
  },
  {
    files: ['src/platform/**'],
    rules: {
      'no-restricted-imports': restrict(
        LUXON,
        layer('services'),
        layer('adapters'),
        layer('handlers'),
      ),
    },
  },
  // Build scripts report to the terminal.
  { files: ['scripts/**'], rules: { 'no-console': 'off' } },
  // The structured logger is the only code allowed to write to the console.
  { files: ['src/platform/logger.ts'], rules: { 'no-console': 'off' } },

  // Shared contracts: no runtime, framework or UI dependencies.
  {
    files: ['packages/shared/**'],
    rules: {
      'no-restricted-imports': restrict({
        regex: '^(@forge/|react(-dom)?$|@atlaskit/|@clockwork/)',
        message: '@clockwork/shared depends on nothing but zod and luxon.',
      }),
    },
  },
  { files: ['packages/shared/src/time/**'], rules: { 'no-restricted-imports': 'off' } },

  // UI packages.
  {
    files: ['packages/ui-*/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'no-restricted-imports': restrict(
        LUXON,
        { regex: '^@forge/(api|resolver)$', message: 'UI code cannot use backend Forge APIs.' },
        {
          regex: '^@forge/bridge$',
          message:
            'Use usePlatform() from @clockwork/ui-shared; only ui-shared/src/platform talks to @forge/bridge.',
        },
      ),
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXAttribute[name.name='style']",
          message: 'No style props. Use cssMap from @atlaskit/css with design tokens.',
        },
      ],
    },
  },
  // Atlassian's design-system and styling-standard rules. The styling config ships its own
  // copy of the design-system plugin, so both are merged onto the directly installed one.
  {
    files: ['packages/ui-*/**/*.tsx'],
    ignores: ['**/*.test.tsx'],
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
  {
    files: ['packages/ui-shared/src/platform/**'],
    rules: { 'no-restricted-imports': restrict(LUXON) },
  },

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
