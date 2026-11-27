#!/usr/bin/env node
// Loads a realistic volume into a running performance stack (stack.mjs up), the way the migration will: every log goes
// through the production import path (POST /imports/analyse + /imports/{id}/commit as an admin), users are created by the
// admin and change their temporary password at first sign-in, issues and comments through the API.
//
//   node scripts/perf/seed-volume.mjs [--name x1] [--projects 40] [--seed 17] [--users 200] [--issues 400]
//                                     [--comments 600] [--close-months 2026-10] [--today 2026-11-25] [--lanes 1]
//                                     [--min-refs 300 --max-refs 800]   (Submittal Ref. Nos per log)
//   node scripts/perf/seed-volume.mjs --name x1 --grow --projects 120 [--lanes 2]
//
// --grow: the stack is seeded already; imports the logs of the projects it does not have yet (e.g. projects 41-120, same
// seed and report date as the first set, so the data grows x3 with the same users), closes October for them and drops
// the cached discovery (targets.json). --lanes N: N imports at once (default 1, as one migrator would).
//
// Writes var/perf/<name>/state.json (throw-away accounts and passwords of this local stack, git-ignored), checkpointed
// after every imported file and every stage, so a re-run resumes. Re-running a finished seed is a no-op.
import { rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { cli, PERF_VAR, prng, readJson, readJsonIfExists, stackDir, stackFile, stateFile, writeJson } from './lib/common.mjs';
import { Histogram } from './lib/histogram.mjs';
import { login, strongPassword } from './lib/http.mjs';
import { databaseFacts, generateWorkbooks, importLogs, pool, tolerant } from './lib/seed-steps.mjs';

const { values } = cli({
  name: { type: 'string', default: 'x1' },
  projects: { type: 'string', default: '40' },
  seed: { type: 'string', default: '17' },
  users: { type: 'string', default: '200' },
  issues: { type: 'string', default: '400' },
  comments: { type: 'string', default: '600' },
  'close-months': { type: 'string', default: '2026-10' },
  today: { type: 'string' },
  lanes: { type: 'string', default: '1' },
  grow: { type: 'boolean', default: false },
  'min-refs': { type: 'string' },
  'max-refs': { type: 'string' },
});
const stack = readJson(stackFile(values.name));
const rng = prng(Number(values.seed) + 1);
const lanes = Number(values.lanes);
/** Submittal Ref. Nos per log (default 300-800); e.g. 150-250 for a go-live-size data set. */
const refs = values['min-refs'] === undefined ? undefined : { min: Number(values['min-refs']), max: Number(values['max-refs'] ?? values['min-refs']) };

/** Saves the state so far (checkpoint): a re-run resumes after the last completed stage. */
function checkpoint(state) {
  writeJson(stateFile(values.name), state);
  return state;
}

const ROLE_MIX = [['TECHNICAL_MANAGER', 0.06, [8, 15]], ['ENGINEER', 0.6, [3, 6]], ['VIEWER', 0.32, [2, 10]], ['ADMIN', 0.02, [0, 0]]];

async function createUsers(admin, projects) {
  const total = Number(values.users);
  const plan = ROLE_MIX.flatMap(([role, share, [min, max]]) =>
    Array.from({ length: Math.max(1, Math.round(total * share)) }, (_, i) => ({ role, i, count: rng.int(min, max) })));
  return pool(plan, 4, async ({ role, i, count }) => {
    const email = `perf.${role.toLowerCase().replace('_', '')}${String(i + 1).padStart(3, '0')}@innovogroup.com`;
    const projectIds = [...new Set(Array.from({ length: count }, () => rng.pick(projects).id))];
    const created = await admin.post('/users', { email, name: `Perf ${role} ${i + 1}`, role, projectIds });
    const password = strongPassword();
    await login(stack.baseUrl, email, created.temporaryPassword, password);
    return { email, password, role, projectIds: role === 'ADMIN' ? projects.map((p) => p.id) : projectIds };
  });
}

function addIssues(writers) {
  const risks = ['Low', 'Medium', 'High'];
  return tolerant(Array.from({ length: Number(values.issues) }, (_, i) => i), 4, (i) =>
    rng.pick(writers).session.post('/issues', {
      type: rng.chance(0.6) ? 'CONCERN' : 'IMPACT', title: `Perf issue ${i + 1}: coordination of interface ${rng.int(1, 300)}`,
      actionBy: rng.pick(['Contractor', 'Consultant', 'Client']), targetDate: `2026-${String(rng.int(1, 12)).padStart(2, '0')}-15`,
      risk: rng.pick(risks), suggestion: 'Agree the interface details in the next coordination meeting.',
    }));
}

/** Comments on Shop Drawings of the writers' own projects (the API checks membership: 403 for anyone else). */
async function addComments(admin, writers, projects) {
  const memberOf = new Map(projects.map((p) => [p.id, writers.filter((w) => w.projectIds.includes(p.id))]));
  const targets = [];
  for (const project of projects.filter((p) => memberOf.get(p.id).length > 0).slice(0, 20)) {
    const page = await admin.get(`/projects/${project.id}/submittals?logType=SD&pageSize=30`);
    for (const item of page.items) targets.push({ projectId: project.id, id: item.id });
  }
  if (targets.length === 0) return { attempted: 0, failures: { 'no-member-project': 1 } };
  return tolerant(Array.from({ length: Number(values.comments) }, (_, i) => i), 4, (i) => {
    const target = rng.pick(targets);
    return rng.pick(memberOf.get(target.projectId)).session.post(`/projects/${target.projectId}/submittals/${target.id}/comments`,
      { body: `Perf comment ${i + 1}: please confirm the revised detail.` });
  });
}

async function closeMonths(admin, projects) {
  const months = values['close-months'].split(',').filter((m) => m !== '');
  const timings = new Histogram();
  const jobs = projects.flatMap((p) => months.flatMap((month) => ['SD', 'MS', 'AB'].map((logType) => ({ p, month, logType }))));
  const outcome = await tolerant(jobs, 2, async ({ p, month, logType }) => {
    const t = performance.now();
    await admin.post(`/projects/${p.id}/snapshots/${month}/close`, { logType });
    timings.record(performance.now() - t);
  });
  return { closes: jobs.length, failures: outcome.failures, ms: timings.summary() };
}

async function signInAdmin(existing) {
  const adminPassword = existing?.admin?.password ?? strongPassword();
  const admin = await login(stack.baseUrl, stack.admin.email, existing?.admin ? adminPassword : stack.admin.temporaryPassword, adminPassword);
  return { admin, adminPassword };
}

/** The report date of a seeded stack's workbooks (older states only have the sample upload's folder). */
const workbookToday = (state) => state.workbooks?.today ?? readJson(resolve(dirname(state.sampleUpload), 'manifest.json')).today;

async function seed(existing) {
  const { admin, adminPassword } = await signInAdmin(existing);
  let state = checkpoint({ ...(existing ?? {}), seeded: false, admin: { email: stack.admin.email, password: adminPassword } });
  const workbooks = generateWorkbooks({ projects: values.projects, seed: values.seed, today: values.today, refs });
  state = checkpoint({ ...state, workbooks: { dir: workbooks.dir, today: workbooks.manifest.today } });
  if (state.imports === undefined) {
    console.log(`[perf:seed] importing ${workbooks.manifest.files.length} logs (${workbooks.manifest.totalRows} rows), ${lanes} at a time ...`);
    const progress = state.importProgress ?? { done: [], projects: {} };
    const { projects, imports } = await importLogs({ admin, dir: workbooks.dir, files: workbooks.manifest.files, progress, lanes,
      save: (p) => checkpoint({ ...state, importProgress: p }) });
    state = checkpoint({ ...state, importProgress: undefined, projects, imports, databaseAfterImport: await databaseFacts(stack.superUrl) });
  }
  if (state.users === undefined) {
    console.log(`[perf:seed] creating ${values.users} users ...`);
    state = checkpoint({ ...state, users: await createUsers(admin, state.projects) });
  }
  if (state.extras === undefined) {
    const engineers = state.users.filter((u) => u.role === 'ENGINEER').slice(0, 8);
    const writers = await Promise.all(engineers.map(async (u) => ({ ...u, session: await login(stack.baseUrl, u.email, u.password) })));
    state = checkpoint({ ...state, extras: { issues: await addIssues(writers), comments: await addComments(admin, writers, state.projects) } });
  }
  const snapshots = state.snapshots ?? await closeMonths(admin, state.projects);
  const database = await databaseFacts(stack.superUrl);
  state = checkpoint({ ...state, seeded: true, seededAt: new Date().toISOString(), snapshots, database,
    sampleUpload: resolve(workbooks.dir, workbooks.manifest.files[0].file) });
  const { imports, extras, databaseAfterImport } = state;
  writeJson(resolve(PERF_VAR, 'results', `seed-${values.name}.json`), { imports, extras, snapshots, database, databaseAfterImport, users: state.users.length });
  console.log(`[perf:seed] done: ${JSON.stringify({ imports: { ...imports, commitTrend: undefined }, extras, snapshots, database })}`);
}

/** --grow: the logs of the projects the stack does not have yet, then October closed for them. Resumable too. */
async function grow(state) {
  const { admin } = await signInAdmin(state);
  const today = workbookToday(state);
  const workbooks = generateWorkbooks({ projects: values.projects, seed: values.seed, today });
  const have = new Set(state.projects.map((p) => p.code));
  const files = workbooks.manifest.files.filter((f) => !have.has(f.projectCode));
  console.log(`[perf:seed] growing ${values.name}: ${files.length} more logs (${files.reduce((s, f) => s + f.rows, 0)} rows), ${lanes} at a time ...`);
  const progress = state.growProgress ?? { done: [], projects: {} };
  const { projects: added, imports } = await importLogs({ admin, dir: workbooks.dir, files, progress, lanes,
    save: (p) => checkpoint({ ...state, growProgress: p }) });
  const snapshots = await closeMonths(admin, added);
  const database = await databaseFacts(stack.superUrl);
  const growth = { at: new Date().toISOString(), projectsBefore: have.size, projectsAfter: have.size + added.length, imports, snapshots, database };
  checkpoint({ ...state, growProgress: undefined, projects: [...state.projects, ...added], growth: [...(state.growth ?? []), growth],
    workbooks: { dir: workbooks.dir, today } });
  rmSync(resolve(stackDir(values.name), 'targets.json'), { force: true });
  writeJson(resolve(PERF_VAR, 'results', `seed-${values.name}-grow-${growth.projectsAfter}.json`), growth);
  console.log(`[perf:seed] grown: ${JSON.stringify({ ...growth, imports: { ...imports, commitTrend: undefined } })}`);
}

const existing = readJsonIfExists(stateFile(values.name));
if (values.grow) {
  if (existing?.seeded !== true) throw new Error(`--grow needs a seeded stack: run seed-volume.mjs --name ${values.name} first`);
  await grow(existing);
} else if (existing?.seeded === true) {
  console.log(`[perf:seed] ${values.name} is already seeded (${existing.projects.length} projects); --grow adds more`);
} else {
  await seed(existing);
}
