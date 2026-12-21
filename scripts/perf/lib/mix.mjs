// What the virtual users ask for. `discover` samples real ids once (projects, submittals, subcontractors); `pageViews`
// turns them into the request list of one session following the page mix of the web app (each page view = the API calls
// the page makes); `SCENARIOS` are the single-endpoint benchmarks of the per-scenario table.
import { readFileSync } from 'node:fs';
import { multipart } from './http.mjs';

const LOG_WEIGHTS = { SD: 50, MS: 35, AB: 15 };
const SORTS = ['-dateSubmitted', 'submittalRef', '-overdueDays', 'status', '-plannedSubmissionDate'];
const SEARCH = ['ARC', 'STR-00', 'Concrete', 'Tower B', '0012', 'Glazing'];
const STATUS_FILTERS = ['UR', 'A,B', 'C,D', 'NS', 'E'];

/** One sample of ids per project, discovered as `session` (an admin locally: every project; remotely the test user). */
export async function discover(session, { perProject = 8, maxProjects = 200 } = {}) {
  const projects = (await session.get('/projects')).items.filter((p) => p.status === undefined || p.status === 'ACTIVE').slice(0, maxProjects);
  const submittals = {};
  for (const project of projects) {
    submittals[project.id] = [];
    for (const logType of ['SD', 'MS', 'AB']) {
      const page = await session.get(`/projects/${project.id}/submittals?logType=${logType}&pageSize=${perProject}&page=2`);
      for (const item of page.items) submittals[project.id].push({ id: item.id, logType });
    }
  }
  const directory = await session.get('/portfolio/subcontractors?logType=SD');
  return {
    projectIds: projects.map((p) => p.id),
    submittals,
    // `(none)` (blank subcontractor) is listed in the directory but has no page (404 by contract).
    subcontractorKeys: directory.items.filter((s) => s.key !== '(none)').slice(0, 40).map((s) => s.key),
  };
}

function registerQuery(rng, logType) {
  const params = new URLSearchParams({ logType, pageSize: '50', sort: rng.pick(SORTS) });
  if (rng.chance(0.3)) params.set('page', String(rng.int(2, 8)));
  const filter = rng.weighted({ none: 40, status: 25, q: 20, overdue: 10, revision: 5 });
  if (filter === 'status') params.set('status', rng.pick(STATUS_FILTERS));
  if (filter === 'q') params.set('q', rng.pick(SEARCH));
  if (filter === 'overdue') params.set('overdue', 'true');
  if (filter === 'revision') params.set('revisionState', 'L,S');
  return params.toString();
}

const get = (route, path) => ({ route, method: 'GET', path: `/api${path}` });

/** The API calls of each page of the web app, by share of page views (stated in the report's load model). */
export const PAGE_MIX = {
  dashboard: 25, portfolio: 10, register: 30, detail: 15, subcontractors: 5, progress: 8, issues: 5, session: 2,
};

function pageCalls(page, rng, t, projectId) {
  const logType = rng.weighted(LOG_WEIGHTS);
  const p = `/projects/${projectId}`;
  switch (page) {
    case 'dashboard':
      return [get('project', p), get('kpis.project', `${p}/kpis?logType=${logType}`)];
    case 'portfolio':
      return [get('portfolio.projects', '/portfolio/projects'), get('kpis.portfolio', `/portfolio/kpis?logType=${logType}`)];
    case 'register': {
      const calls = [get('register', `${p}/submittals?${registerQuery(rng, logType)}`)];
      return rng.chance(0.3) ? [...calls, get('filter-options', `${p}/filter-options?logType=${logType}`)] : calls;
    }
    case 'detail': {
      const s = rng.pick(t.submittals[projectId] ?? []);
      if (s === undefined) return [get('register', `${p}/submittals?logType=SD&pageSize=50`)];
      const base = `${p}/submittals/${s.id}`;
      return [get('submittal', base), get('submittal.revisions', `${base}/revisions`), get('submittal.comments', `${base}/comments`)];
    }
    case 'subcontractors':
      return rng.chance(0.6) || t.subcontractorKeys.length === 0
        ? [get('subcontractors', `/portfolio/subcontractors?logType=${logType}`)]
        : [get('subcontractor', `/portfolio/subcontractors/${encodeURIComponent(rng.pick(t.subcontractorKeys))}?logType=SD`)];
    case 'progress':
      return [get('months', `${p}/months?logType=${logType}`), get('kpis.project', `${p}/kpis?logType=${logType}`)];
    case 'issues':
      return [get('issues', `/issues?pageSize=25${rng.chance(0.5) ? '&status=OPEN' : ''}`)];
    default:
      return [get('me', '/me')];
  }
}

/** ~`views` page views of one session on the projects it may see; autocannon cycles through the list. */
export function pageViews(rng, targets, projectIds, views = 120) {
  const visible = projectIds.filter((id) => targets.submittals[id] !== undefined);
  const list = [];
  for (let i = 0; i < views; i += 1) {
    const page = rng.weighted(PAGE_MIX);
    list.push(...pageCalls(page, rng, targets, rng.pick(visible.length > 0 ? visible : targets.projectIds)));
  }
  return list;
}

/** Mean API calls per page view of PAGE_MIX (for the load model: req/s = page views/s x this). */
export function callsPerView(rng, targets) {
  const sample = pageViews(rng, targets, targets.projectIds, 2000);
  return sample.length / 2000;
}

/**
 * Single-endpoint scenarios. `build(rng, targets, session)` gives the request list of one connection. `role` says which
 * accounts run it locally; remote runs (Azure, read-only test user) skip the ones marked `write`.
 */
export const SCENARIOS = {
  signin: { role: 'any', write: true, connections: 8, build: (rng, t, s) => [{ route: 'signin', method: 'POST', path: '/api/auth/login', body: JSON.stringify({ email: s.email, password: s.password }), headers: { 'content-type': 'application/json' }, anonymous: true }] },
  me: { role: 'any', build: () => [get('me', '/me')] },
  'kpis.project': { role: 'member', build: (rng, t, s) => Array.from({ length: 30 }, () => get('kpis.project', `/projects/${rng.pick(s.projectIds)}/kpis?logType=${rng.weighted(LOG_WEIGHTS)}`)) },
  'kpis.portfolio': { role: 'admin', build: (rng) => Array.from({ length: 30 }, () => get('kpis.portfolio', `/portfolio/kpis?logType=${rng.weighted(LOG_WEIGHTS)}`)) },
  register: { role: 'member', build: (rng, t, s) => Array.from({ length: 60 }, () => { const lt = rng.weighted(LOG_WEIGHTS); return get('register', `/projects/${rng.pick(s.projectIds)}/submittals?${registerQuery(rng, lt)}`); }) },
  'register.portfolio': { role: 'admin', build: (rng) => Array.from({ length: 30 }, () => get('register.portfolio', `/portfolio/submittals?${registerQuery(rng, rng.weighted(LOG_WEIGHTS))}`)) },
  submittal: { role: 'member', build: (rng, t, s) => Array.from({ length: 40 }, () => { const pid = rng.pick(s.projectIds); const x = rng.pick(t.submittals[pid] ?? []); return x === undefined ? get('me', '/me') : get('submittal', `/projects/${pid}/submittals/${x.id}`); }) },
  subcontractors: { role: 'admin', build: (rng) => Array.from({ length: 10 }, () => get('subcontractors', `/portfolio/subcontractors?logType=${rng.weighted(LOG_WEIGHTS)}`)) },
  progress: { role: 'member', build: (rng, t, s) => Array.from({ length: 30 }, () => get('months', `/projects/${rng.pick(s.projectIds)}/months?logType=${rng.weighted(LOG_WEIGHTS)}`)) },
  // ADR-0031: every export is one project, by whole months (there is no portfolio export).
  'export.project': { role: 'member', connections: 2, build: (rng, t, s) => [get('export.project', `/projects/${rng.pick(s.projectIds)}/exports/submittals?logType=SD&fromMonth=2026-01&toMonth=2026-12`)] },
  'upload.analyse': { role: 'writer', write: true, connections: 2, build: (rng, t, s, options) => [analyseRequest(options.sampleUpload)] },
};

function analyseRequest(file) {
  const { body, contentType } = multipart('perf-analyse.xlsx', readFileSync(file));
  return { route: 'upload.analyse', method: 'POST', path: '/api/imports/analyse', body, headers: { 'content-type': contentType }, csrf: true };
}
