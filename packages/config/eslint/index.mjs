import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import globals from 'globals';
import vitest from '@vitest/eslint-plugin';
import playwright from 'eslint-plugin-playwright';

/** Features of apps/web (docs/design/screens.md). A feature may not import any other one. */
export const FEATURES = [
  'dashboard',
  'progress',
  'pipeline',
  'register',
  'import',
  'issues',
  'subcontractors',
];

const ignores = [
  '**/node_modules/**',
  '**/.next/**',
  '**/dist/**',
  '**/coverage/**',
  '**/storybook-static/**',
  '**/.turbo/**',
  '**/next-env.d.ts',
];

/** Patterns that point at the feature folder `name`, however it is imported. */
const featurePatterns = (name) => [
  `@/features/${name}`,
  `@/features/${name}/**`,
  `**/features/${name}`,
  `**/features/${name}/**`,
  `../${name}`,
  `../${name}/**`,
  `../../${name}`,
  `../../${name}/**`,
  `../../../${name}`,
  `../../../${name}/**`,
];

const featureBoundaryConfigs = FEATURES.map((self) => ({
  files: [`src/features/${self}/**/*.{ts,tsx}`],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          {
            group: FEATURES.filter((f) => f !== self).flatMap(featurePatterns),
            message:
              'Features must not import other features (CONTRIBUTING.md section 4.3). Move shared code to src/shared or packages/ui.',
          },
        ],
      },
    ],
  },
}));

export const base = tseslint.config(
  { ignores },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    languageOptions: { globals: { ...globals.node } },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/ban-ts-comment': [
        'error',
        { 'ts-ignore': true, 'ts-expect-error': true, 'ts-nocheck': true },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
      'max-lines': ['error', { max: 300, skipBlankLines: true, skipComments: true }],
      'max-lines-per-function': [
        'error',
        { max: 40, skipBlankLines: true, skipComments: true, IIFEs: true },
      ],
      // CONTRIBUTING.md 4.6b: no direct fetch; use src/shared/api (overridden below for that folder).
      'no-restricted-globals': [
        'error',
        { name: 'fetch', message: 'Use the ApiClient from src/shared/api (CONTRIBUTING.md 4.6b).' },
      ],
      'no-restricted-properties': [
        'error',
        { object: 'window', property: 'fetch', message: 'Use src/shared/api.' },
        { object: 'globalThis', property: 'fetch', message: 'Use src/shared/api.' },
      ],
    },
  },
  {
    // Documented override: the only place allowed to call fetch.
    files: ['src/shared/api/**'],
    rules: { 'no-restricted-globals': 'off', 'no-restricted-properties': 'off' },
  },
  {
    // Documented override: test/story/config bodies are long by nature (describe blocks, setup).
    // max-lines (file size) still applies. src/shared/api/contract = reusable contract test suite (ADR-0006).
    files: [
      '**/*.{test,spec}.{ts,tsx}',
      '**/*.stories.{ts,tsx}',
      '**/e2e/**',
      '**/src/shared/api/contract/**',
      '**/*.config.{ts,mjs,cjs,js}',
      '**/eslint/**',
    ],
    rules: { 'max-lines-per-function': 'off' },
  },
  {
    files: ['**/*.{cjs,js}'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  // Unit, integration and contract tests (Vitest): the plugin's recommended rules.
  {
    files: ['**/*.{test,spec}.{ts,tsx}', '**/test/**/*.{ts,tsx}', '**/src/shared/api/contract/**/*.ts'],
    ignores: ['**/e2e/**'],
    plugins: { vitest },
    rules: {
      ...vitest.configs.recommended.rules,
      // Vitest's expect takes a message as its second argument: expect(value, 'what failed').
      'vitest/valid-expect': ['error', { maxArgs: 2 }],
      // A focused test silently skips the rest of the suite; a skipped one is reported (the lint run allows no warning
      // where it is strict).
      'vitest/no-focused-tests': 'error',
      'vitest/no-disabled-tests': 'warn',
      // Type-level checks (expectTypeOf), Supertest's request(...).expect(...) and shared checks named expect... /
      // assert... count as assertions.
      'vitest/expect-expect': [
        'error',
        { assertFunctionNames: ['expect', 'expectTypeOf', 'expect*', 'assert*', 'request.**.expect'] },
      ],
      // Not turned on: the security and database suites branch on what the server answered (a refused or a stored
      // upload, the owner's or another role's error code) and check each branch; splitting them would hide that.
      'vitest/no-conditional-expect': 'off',
    },
  },
  // Browser checks (Playwright): the plugin's recommended rules.
  {
    files: ['**/e2e/**/*.ts'],
    plugins: playwright.configs['flat/recommended'].plugins,
    rules: {
      ...playwright.configs['flat/recommended'].rules,
      // The flows assert inside their step helpers (signIn waits for the app, expectRegisterTotal checks the count).
      'playwright/expect-expect': [
        'warn',
        {
          assertFunctionNames: [
            'signIn', 'firstSignIn', 'signOut', 'expectRegisterTotal', 'expectRoleRefused', 'scan', 'tabTo', 'openFirstRow',
            'uploadLog', 'chooseUpload', 'importOldFormat',
          ],
        },
      ],
      // Describe names built from a variant ("light-1440") are strings at run time.
      'playwright/valid-title': ['error', { ignoreTypeOfDescribeName: true }],
      // A check that only applies to some deployments (https) is skipped by a condition, never unconditionally.
      'playwright/no-skipped-test': ['warn', { allowConditional: true }],
    },
  },
);

export const reactConfig = tseslint.config(
  ...base,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: { react, 'react-hooks': reactHooks, 'jsx-a11y': jsxA11y },
    settings: { react: { version: 'detect' } },
    rules: {
      ...react.configs.recommended.rules,
      ...react.configs['jsx-runtime'].rules,
      ...reactHooks.configs.recommended.rules,
      ...jsxA11y.flatConfigs.recommended.rules,
      'react/prop-types': 'off',
    },
  },
  ...featureBoundaryConfigs,
  {
    files: ['src/shared/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/features/**', '**/features/**'],
              message: 'src/shared must not import features (CONTRIBUTING.md section 3).',
            },
          ],
        },
      ],
    },
  },
);

export default base;
