import { base } from '@innovo/config/eslint';

export default [
  ...base,
  { ignores: ['apps/**', 'packages/**', 'docs/**', 'source-data/**'] },
  // Development and CI scripts talk to the API and the database directly: the "only through src/shared/api" rule is for
  // the web app (the API client rule) and does not apply to them.
  { files: ['scripts/**'], rules: { 'no-restricted-globals': 'off', 'no-restricted-properties': 'off' } },
  // The diagram script runs its page.evaluate callbacks in a browser page, where window exists.
  { files: ['scripts/docs/**'], languageOptions: { globals: { window: 'readonly' } } },
];
