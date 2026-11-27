/**
 * Architecture boundaries from CONTRIBUTING.md section 4. Run: pnpm arch:check
 * Complemented by ESLint rules in packages/config/eslint (fetch ban, feature imports).
 */
const NOT_TESTS = '\\.(test|spec|stories)\\.(ts|tsx)$|/__tests__/|^apps/web/e2e/|^e2e/|^apps/api/test/';
/** Backend boundaries (module graph, layers, vendor SDK confinement): owned by the architect, ADR-0014. */
const { apiRules } = require('./apps/api/arch-rules.cjs');

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Circular dependencies make modules impossible to reason about.',
      from: {},
      to: { circular: true },
    },
    {
      name: 'features-no-cross-import',
      severity: 'error',
      comment: 'CONTRIBUTING.md 4.3: a web feature must not import another feature.',
      from: { path: '^apps/web/src/features/([^/]+)/' },
      to: {
        path: '^apps/web/src/features/([^/]+)/',
        pathNot: '^apps/web/src/features/$1/',
      },
    },
    {
      name: 'shared-no-features',
      severity: 'error',
      comment: 'src/shared is cross-feature infrastructure and must not depend on features.',
      from: { path: '^apps/web/src/shared/' },
      to: { path: '^apps/web/src/features/' },
    },
    {
      name: 'packages-no-apps',
      severity: 'error',
      comment: 'Workspace packages must never depend on applications.',
      from: { path: '^packages/' },
      to: { path: '^apps/' },
    },
    {
      name: 'domain-is-pure',
      severity: 'error',
      comment:
        'packages/domain holds pure business rules: no other workspace package, no npm dependency.',
      from: { path: '^packages/domain/src/', pathNot: NOT_TESTS },
      to: {
        pathNot: ['^packages/domain/src/'],
        dependencyTypesNot: ['core'],
      },
    },
    {
      name: 'importer-no-db-or-apps',
      severity: 'error',
      comment: 'packages/importer is pure (xlsx -> records): no DB/ORM, no apps, no web libs.',
      from: { path: '^packages/importer/src/' },
      to: { path: ['^apps/', '(^|/)node_modules/(@prisma|prisma|pg|react|next)(/|$)'] },
    },
    {
      name: 'app-routes-no-mocks',
      severity: 'error',
      comment: 'src/app must not reach into src/mocks internals; use src/shared/api.',
      from: { path: '^apps/web/src/app/' },
      to: { path: '^apps/web/src/mocks/' },
    },
    {
      name: 'mocks-only-via-shared-api',
      severity: 'error',
      comment: 'Nothing imports src/mocks except src/shared/api (mock -> live is one setting).',
      from: { path: '^apps/web/src/', pathNot: ['^apps/web/src/(shared/api|mocks)/', NOT_TESTS] },
      to: { path: '^apps/web/src/mocks/' },
    },
    {
      name: 'contract-suite-only-from-tests',
      severity: 'error',
      comment:
        'ADR-0006: src/shared/api/contract holds the reusable API contract test suite; only tests may import it.',
      from: { pathNot: [NOT_TESTS, '^apps/web/src/shared/api/contract/'] },
      to: { path: '^apps/web/src/shared/api/contract/' },
    },
    {
      name: 'no-test-code-in-prod',
      severity: 'error',
      comment: 'Production code must not import test or story files.',
      from: { pathNot: NOT_TESTS },
      to: { path: '\\.(test|spec|stories)\\.(ts|tsx)$' },
    },
    ...apiRules,
  ],
  options: {
    // Generated Prisma client: dependencies on it are checked, its own (circular) internals are not cruised.
    doNotFollow: { path: ['node_modules', '^apps/api/src/database/generated/'] },
    // Build output of our own apps/packages only: npm packages that ship in dist/ (e.g. pg-boss) must stay visible
    // to the vendor rules. var/ is git-ignored local runtime data (perf builds, drill results, storage).
    exclude: { path: '^(apps|packages)/[^/]+/(\\.next|dist|coverage|storybook-static|\\.turbo|var)/' },
    tsPreCompilationDeps: true,
    combinedDependencies: true,
    tsConfig: { fileName: 'tsconfig.depcruise.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      mainFields: ['module', 'main', 'types'],
      extensions: ['.ts', '.tsx', '.js', '.mjs', '.cjs', '.json'],
    },
    reporterOptions: { text: { highlightFocused: true } },
  },
};
