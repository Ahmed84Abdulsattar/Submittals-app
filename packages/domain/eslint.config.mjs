import { base } from '@innovo/config/eslint';

export default [
  ...base,
  {
    // CONTRIBUTING.md 4.7 / ADR-0005: rules receive project settings as data; only the public entry
    // (index.ts) re-exports the i-128 seed for the mock API and tests.
    files: ['src/**/*.ts'],
    ignores: ['src/index.ts', 'src/seed/**', 'src/**/*.test.ts', 'src/__tests__/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/seed', '**/seed/**'],
              message: 'Rules must take ProjectSettings as a parameter, not import seed data (ADR-0005).',
            },
          ],
        },
      ],
    },
  },
];
