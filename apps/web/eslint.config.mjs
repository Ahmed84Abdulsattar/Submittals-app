import { reactConfig } from '@innovo/config/eslint';

/**
 * A page link written by hand (`/progress?project=…`) drifts from the page it opens when a route or parameter is
 * renamed: src/shared/navigation/routes.ts is the one place that builds them. The pattern spells "/" as \x2F because
 * the selector syntax ends a regular expression at a plain slash; `/imports/…` (an API path) does not match, and the
 * API client (src/shared/api, whose paths such as `/projects/…` share page names) is left out. A plain string is
 * caught only when it carries a query (`'/import?upload=1'`): a bare page path such as `'/submittals'` is fine.
 */
const PAGES = '(submittals|progress|updates|import|month-end|subcontractors|projects|packages|look-ahead)';
const PAGE_LINK = `^\\x2F${PAGES}([?\\x2F]|$)`;
const PAGE_QUERY = `^\\x2F${PAGES}\\?`;

export default [
  ...reactConfig,
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/shared/navigation/routes.ts', 'src/shared/api/**', 'src/**/*.test.{ts,tsx}', 'src/**/test-*.{ts,tsx}', 'src/**/test/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: `TemplateLiteral[quasis.0.value.raw=/${PAGE_LINK}/]`,
          message: 'Build page links with the helpers of src/shared/navigation/routes.ts (registerHref, progressHref, …).',
        },
        {
          selector: `Literal[value=/${PAGE_QUERY}/]`,
          message: 'Build page links with the helpers of src/shared/navigation/routes.ts (registerHref, progressHref, …).',
        },
      ],
    },
  },
];
