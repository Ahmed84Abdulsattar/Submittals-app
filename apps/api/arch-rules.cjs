/**
 * dependency-cruiser rules for apps/api (CONTRIBUTING.md §2b, §4; docs/02 §3-4; ADR-0002, ADR-0009, ADR-0014).
 * Loaded by the root .dependency-cruiser.cjs; run with `pnpm arch:check`. Owner: architect.
 */
const API = '^apps/api/src/';
const MOD = `${API}modules/`;
/** One module folder: `identity`, ..., or `integrations/<system>`. Capture group 1 = the module path. */
const MODULE = '(integrations/[^/]+|[^/]+)';
const API_TESTS = '\\.(test|spec)\\.ts$|^apps/api/test/|\\.fixture\\.ts$';

/**
 * docs/02 §3: the only allowed module → module dependencies (through index.ts). Event subscribers depend on the
 * publisher's index (it exports the event definition). Every module may use identity (users, permissions).
 * Adding a module or an arrow: change docs/02 §3 (diagram + table) in the same pull request.
 */
const ALLOWED = {
  identity: [],
  projects: ['files', 'identity'], // D43: project photo bytes through the files module's StoragePort (ADR-0016)
  subcontractors: ['projects', 'submittals', 'identity'],
  files: ['identity'],
  submittals: ['projects', 'files', 'identity'],
  issues: ['submittals', 'identity'], // ADR-0017 A2: the submittals an issue affects
  lessons: ['identity'],
  'integrations/sharepoint': ['files', 'identity'],
  importing: ['submittals', 'projects', 'integrations/sharepoint', 'files', 'identity'],
  reporting: ['submittals', 'projects', 'subcontractors', 'importing', 'issues', 'identity'],
  'project-admin': ['projects', 'importing', 'submittals', 'reporting', 'issues', 'lessons', 'files', 'identity'],
};
const KNOWN = `${MOD}(${Object.keys(ALLOWED).join('|')})/`;
const esc = (name) => name.replace('/', '\\/');

const moduleGraphRules = Object.entries(ALLOWED).map(([name, allowed]) => ({
  name: `api-module-graph-${name.replace('/', '-')}`,
  severity: 'error',
  comment: `docs/02 §3: ${name} may only depend on ${allowed.join(', ') || 'no other module'}.`,
  from: { path: `${MOD}${esc(name)}/` },
  to: {
    path: MOD,
    pathNot: [`${MOD}${esc(name)}/`, ...allowed.map((a) => `${MOD}${esc(a)}/index\\.ts$`)],
  },
}));

const layerRules = [
  {
    name: 'api-module-public-api-only',
    severity: 'error',
    comment: 'CONTRIBUTING.md §4.2: another module is reached only through its index.ts (or its events).',
    from: { path: `${MOD}${MODULE}/` },
    to: { path: MOD, pathNot: [`${MOD}$1/`, `${MOD}${MODULE}/index\\.ts$`] },
  },
  {
    name: 'api-module-registered',
    severity: 'error',
    comment: 'A new module folder needs its arrows in apps/api/arch-rules.cjs (ALLOWED) and docs/02 §3.',
    from: { path: MOD, pathNot: KNOWN },
    to: {},
  },
  {
    name: 'api-domain-is-pure',
    severity: 'error',
    comment: 'CONTRIBUTING.md §4.1: a module domain imports only itself and @innovo/domain (no Nest, Prisma, npm, node).',
    from: { path: `${MOD}${MODULE}/domain/`, pathNot: API_TESTS },
    to: { pathNot: [`${MOD}$1/domain/`, '^packages/domain/src/'] },
  },
  {
    name: 'api-application-inward-only',
    severity: 'error',
    comment: 'CONTRIBUTING.md §4.1: application depends on domain and ports, never on its http or infrastructure.',
    from: { path: `${MOD}${MODULE}/application/`, pathNot: API_TESTS },
    to: { path: [`${MOD}$1/(http|infrastructure)/`, `${API}(database|common)/`] },
  },
  {
    name: 'api-application-no-vendor-libs',
    severity: 'error',
    comment: 'Use cases may use @nestjs/common (DI decorators) and zod only; everything else goes behind a port.',
    from: { path: `${MOD}${MODULE}/application/`, pathNot: API_TESTS },
    to: {
      dependencyTypes: ['npm', 'npm-dev', 'npm-optional', 'npm-peer', 'npm-no-pkg', 'npm-unknown'],
      pathNot: ['(^|/)node_modules/(@nestjs/common|zod)/', '^packages/(domain|contracts|importer)/src/'],
    },
  },
  {
    name: 'api-http-not-infrastructure',
    severity: 'error',
    comment: 'CONTRIBUTING.md §4.1/§4.5: controllers call use cases, never repositories or the database.',
    from: { path: `${MOD}${MODULE}/http/`, pathNot: API_TESTS },
    to: { path: [`${MOD}$1/infrastructure/`, `${API}database/`] },
  },
  {
    name: 'api-infrastructure-not-http',
    severity: 'error',
    comment: 'Adapters implement ports; they do not depend on controllers.',
    from: { path: `${MOD}${MODULE}/infrastructure/` },
    to: { path: `${MOD}$1/http/` },
  },
];

const sharedLayerRules = [
  {
    name: 'api-common-no-modules',
    severity: 'error',
    comment: 'src/common (HTTP layer) declares ports (SESSION_STORE, PROJECT_ACCESS); modules implement them.',
    from: { path: `${API}common/` },
    to: { path: `${API}(modules|database)/` },
  },
  {
    name: 'api-database-no-modules',
    severity: 'error',
    comment: 'src/database is shared infrastructure: it never depends on modules or the HTTP layer.',
    from: { path: `${API}database/` },
    to: { path: `${API}(modules|common)/` },
  },
  {
    name: 'api-platform-is-kernel',
    severity: 'error',
    comment: 'src/platform (config, clock, events, jobs, persistence ports, paging, ...) is the shared kernel: it depends on no app code.',
    from: { path: `${API}platform/` },
    to: { path: `${API}(modules|common|database)/` },
  },
  {
    name: 'api-platform-public-api-only',
    severity: 'error',
    comment: 'Use src/platform/<part>/index.ts (adapters and internals stay private; jobs/testing.ts and persistence/testing.ts are for tests).',
    from: { pathNot: [`${API}platform/`, API_TESTS] },
    to: { path: `${API}platform/`, pathNot: [`${API}platform/[^/]+/index\\.ts$`, `${API}platform/json\\.ts$`] },
  },
];

const nm = (pkgs) => `(^|/)node_modules/(${pkgs})/`;

const vendorRules = [
  {
    name: 'api-prisma-only-in-repositories',
    severity: 'error',
    comment: 'Prisma / pg only in src/database and modules/*/infrastructure (CONTRIBUTING.md §4.5).',
    from: { path: API, pathNot: [`${API}database/`, `${MOD}${MODULE}/infrastructure/`, `${API}[^/]+\\.module\\.ts$`, API_TESTS] },
    to: { path: [nm('@prisma/[^/]+|prisma|\\.prisma|pg'), `${API}database/`] },
  },
  {
    name: 'api-pg-boss-only-in-jobs-adapter',
    severity: 'error',
    comment: 'ADR-0014: pg-boss lives behind the JobQueue port (src/platform/jobs/infrastructure).',
    from: { pathNot: `${API}platform/jobs/infrastructure/` },
    to: { path: nm('pg-boss') },
  },
  {
    name: 'api-graph-only-in-sharepoint-adapter',
    severity: 'error',
    comment: 'ADR-0002/0009: Microsoft Graph / Entra SDKs only in modules/integrations/sharepoint/infrastructure.',
    from: { pathNot: `${MOD}integrations/sharepoint/infrastructure/` },
    to: { path: nm('@microsoft/[^/]+|@azure/msal-[^/]+|@azure/identity') },
  },
  {
    name: 'api-cloud-sdks-only-in-infrastructure',
    severity: 'error',
    comment: 'ADR-0002: Azure Blob, SMTP and other vendor SDKs only inside an infrastructure adapter.',
    from: { pathNot: `${MOD}${MODULE}/infrastructure/` },
    to: { path: nm('@azure/[^/]+|@aws-sdk/[^/]+|nodemailer|googleapis') },
  },
  {
    name: 'api-xlsx-only-in-importer',
    severity: 'error',
    comment: 'Workbooks are read and written by packages/importer only (ADR-0007).',
    from: { pathNot: '^packages/importer/' },
    to: { path: nm('xlsx') },
  },
  {
    name: 'apps-no-cross-app',
    severity: 'error',
    comment: 'apps/web and apps/api share code only through packages/* (contracts, domain, importer).',
    from: { path: '^apps/(web|api)/' },
    to: { path: '^apps/(web|api)/', pathNot: '^apps/$1/' },
  },
  {
    name: 'api-test-helpers-only-in-tests',
    severity: 'error',
    comment: 'Test doubles (src/platform/jobs/testing.ts, *.fixture.ts) are imported by tests only; persistence/testing.ts is kept out by api-platform-public-api-only.',
    from: { path: '^apps/api/', pathNot: API_TESTS },
    to: { path: [`${API}platform/jobs/testing\\.ts$`, `${API}.+\\.fixture\\.ts$`] },
  },
];

module.exports = { apiRules: [...moduleGraphRules, ...layerRules, ...sharedLayerRules, ...vendorRules] };
