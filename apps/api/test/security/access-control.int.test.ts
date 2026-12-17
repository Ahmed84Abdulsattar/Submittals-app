import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AttackClient, Hit } from './attack-client';
import { allowed, bodyOf, fillPath, multipartFieldsOf, operations, pathValues, type Operation } from './operations';
import { describeHit, fingerprint, leaksInternals, leaksOtherProject, type Fingerprint } from './probes';
import { NON_ADMIN_ROLES, ROLE_KEYS, startWorld, workbookFor, type RoleKey, type World } from './world';

/**
 * OWASP A01 Broken access control (penetration test, D63). Generated from openapi.json: EVERY operation x EVERY role x the
 * other project's ids. The API checks the session, then the permission (403), then the project scope (404, the same
 * answer as for a project that does not exist), then the object belongs to the project in the path.
 */
const ROLE_OF: Readonly<Record<RoleKey, 'ADMIN' | 'TECHNICAL_MANAGER' | 'ENGINEER' | 'VIEWER'>> = {
  admin: 'ADMIN', tm: 'TECHNICAL_MANAGER', engineer: 'ENGINEER', viewer: 'VIEWER',
};
const ALL = operations();
const PUBLIC = new Set(['GET /health', 'POST /auth/login']);

function call(client: AttackClient, op: Operation, path: string, options: { anonymous?: boolean; cookie?: string } = {}): Promise<Hit> {
  const headers = options.cookie === undefined ? undefined : { cookie: options.cookie };
  const base = { ...(options.anonymous === true ? { anonymous: true } : {}), ...(headers ? { headers } : {}) };
  if (op.multipart)
    return client.send(op.method, path, { ...base, files: [{ name: 'log.xlsx', bytes: workbookFor('i901', 'Our Tower', 2) }], fields: multipartFieldsOf(op) });
  return client.send(op.method, path, op.method === 'get' || op.method === 'delete' ? base : { ...base, body: bodyOf(op) });
}

describe('broken access control: every endpoint x role x project (A01)', () => {
  let world: World;
  let before: Fingerprint;

  beforeAll(async () => {
    world = await startWorld();
    before = await fingerprint(world);
  }, 300_000);
  afterAll(async () => {
    await world?.close();
  });

  it('every operation declares an access rule, and only health and sign-in are public', () => {
    expect(ALL.length).toBeGreaterThan(90);
    expect(ALL.filter((op) => op.permission === 'MISSING').map((op) => op.key)).toEqual([]);
    expect(ALL.filter((op) => op.permission === 'public').map((op) => op.key).sort()).toEqual([...PUBLIC].sort());
  });

  it('refuses every non-public operation without a session, with a forged session and with a stolen-then-ended one (401)', async () => {
    const values = pathValues(world.ids);
    const ended = await world.newUser('VIEWER', [world.ids.p1]);
    const stolen = ended.client.clone();
    await ended.client.post('/auth/logout');
    const failures: string[] = [];
    for (const op of ALL.filter((o) => !PUBLIC.has(o.key))) {
      const path = fillPath(op.path, values);
      const attempts: [string, Hit][] = [
        ['anonymous', await call(world.anonymous(), op, path, { anonymous: true })],
        ['forged', await call(world.anonymous(), op, path, { anonymous: true, cookie: 'innovo_session=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' })],
        ['ended', await call(stolen, op, path)],
      ];
      for (const [how, hit] of attempts) if (hit.status !== 401) failures.push(describeHit(`${how} ${op.key}`, hit));
    }
    expect(failures).toEqual([]);
  }, 300_000);

  it('refuses every operation a role lacks the permission for with 403, before anything runs (vertical)', async () => {
    const values = pathValues(world.ids);
    const failures: string[] = [];
    let checked = 0;
    for (const op of ALL) {
      for (const role of ROLE_KEYS) {
        if (allowed(ROLE_OF[role], op)) continue;
        checked += 1;
        const hit = await call(world.as[role], op, fillPath(op.path, values));
        if (hit.status !== 403) failures.push(describeHit(`${role} ${op.key}`, hit));
      }
    }
    expect(failures).toEqual([]);
    // Admin-only routes x 3 roles, plus the Technical Manager's corrections refused to the others (admin included).
    expect(checked).toBeGreaterThan(100);
  }, 300_000);

  it("answers 404 for every project-scoped operation on another project's id, the PENDING project and an unknown id (horizontal)", async () => {
    const failures: string[] = [];
    let checked = 0;
    for (const target of ['p2', 'pending', 'unknown'] as const) {
      const values = { ...pathValues(world.ids, 'p2'), projectId: target === 'p2' ? world.ids.p2 : target === 'pending' ? world.ids.pending : '00000000-0000-4000-8000-0000000000ff' };
      for (const op of ALL.filter((o) => o.path.includes('{projectId}'))) {
        for (const role of NON_ADMIN_ROLES) {
          if (!allowed(ROLE_OF[role], op)) continue;
          checked += 1;
          const path = fillPath(op.path, values);
          const hit = await call(world.as[role], op, path);
          if (hit.status !== 404 || leaksOtherProject(hit, world, path) !== null || leaksInternals(hit) !== null)
            failures.push(describeHit(`${role} ${target} ${op.key}`, hit));
        }
      }
    }
    expect(failures).toEqual([]);
    expect(checked).toBeGreaterThan(150);
  }, 300_000);

  it("refuses an object of the other project reached through our project's path, for every role incl. admin (IDOR)", async () => {
    const mixed = { ...pathValues(world.ids, 'p2'), projectId: world.ids.p1 };
    const attachmentOnly = { ...pathValues(world.ids, 'p1'), attachmentId: world.ids.p2Attachment };
    const failures: string[] = [];
    const scoped = ALL.filter((o) => o.path.includes('{projectId}') && /\{(submittalId|fileId|runId|attachmentId)\}/.test(o.path));
    expect(scoped.length).toBeGreaterThan(15);
    for (const values of [mixed, attachmentOnly]) {
      for (const op of scoped) {
        if (values === attachmentOnly && !op.path.includes('{attachmentId}')) continue;
        for (const role of ROLE_KEYS) {
          if (!allowed(ROLE_OF[role], op)) continue;
          const path = fillPath(op.path, values);
          const hit = await call(world.as[role], op, path);
          const refused = hit.status === 404 || hit.status === 409 || hit.status === 422;
          if (!refused || (role !== 'admin' && leaksOtherProject(hit, world, path) !== null))
            failures.push(describeHit(`${role} ${op.key}`, hit));
        }
      }
    }
    expect(failures).toEqual([]);
    expect(await fingerprint(world)).toEqual(before);
  }, 300_000);

  it('keeps list, portfolio, filter and query-parameter routes to the caller\'s projects', async () => {
    const p2 = world.ids.p2;
    const probes = [
      '/projects', '/projects?logType=MS', '/portfolio/projects?logType=MS', '/portfolio/filter-options?logType=MS', '/portfolio/updates?logType=MS',
      `/portfolio/kpis?logType=MS&projectIds=${p2}`, `/portfolio/submittals?logType=MS&projectIds=${p2}&pageSize=200`,
      `/portfolio/exports/submittals?logType=MS&projectIds=${p2}`, `/portfolio/corrections?projectIds=${p2}`, `/portfolio/exports/corrections?projectIds=${p2}`, `/portfolio/subcontractors?logType=MS&projectIds=${p2}`,
      `/portfolio/subcontractors/${encodeURIComponent('secret-p2 subcon')}?logType=MS`, '/portfolio/snapshots/2026-09?logType=MS',
      `/mapping-profiles?projectId=${p2}`, `/projects/${world.ids.p1}/sync-runs?fileId=${world.ids.p2File}`,
      `/projects/${world.ids.p1}/row-warnings?syncRunId=${world.ids.p2Run}`, '/issues', '/lessons', '/me', '/app-config',
    ];
    const failures: string[] = [];
    for (const role of NON_ADMIN_ROLES) {
      for (const path of probes) {
        const hit = await world.as[role].get(path);
        if (hit.status >= 500 || leaksOtherProject(hit, world, path) !== null) failures.push(describeHit(`${role} ${path}`, hit));
      }
      const me = (await world.as[role].get('/me')).json as { projectIds: string[] };
      expect(me.projectIds).toEqual([world.ids.p1]);
    }
    expect(failures).toEqual([]);
  }, 120_000);

  it("refuses to import into another project by its Project Code (C4), and to commit another user's analysed upload", async () => {
    const { engineer, outsider } = world.as;
    const analysed = await engineer.upload('/imports/analyse', [{ name: 'p2.xlsx', bytes: workbookFor(world.ids.p2Code, 'Hijack', 3) }]);
    expect(analysed.status).toBe(200);
    expect(leaksOtherProject(analysed, world)).toBeNull();
    const uploadId = String((analysed.json as { uploadId: string }).uploadId);
    expect((await engineer.post(`/imports/${uploadId}/commit`, { logType: 'MS', projectCode: world.ids.p2Code })).status).toBe(403);
    const byCode = await engineer.upload('/source-files/upload', [{ name: 'p2.xlsx', bytes: workbookFor(world.ids.p2Code, 'Hijack', 3) }]);
    expect([403, 404, 422]).toContain(byCode.status);

    const ours = await engineer.upload('/imports/analyse', [{ name: 'p1.xlsx', bytes: workbookFor(world.ids.p1Code, 'Our Tower', 3) }]);
    const ourUpload = String((ours.json as { uploadId: string }).uploadId);
    const stolen = await outsider.post(`/imports/${ourUpload}/commit`, { logType: 'MS', projectCode: world.ids.p1Code });
    // The same answer as for an upload id that never existed: the outsider learns nothing about ours.
    const unknown = await outsider.post('/imports/00000000-0000-4000-8000-0000000000aa/commit', { logType: 'MS', projectCode: world.ids.p1Code });
    expect([403, 404, 410]).toContain(stolen.status);
    expect(stolen.status).toBe(unknown.status);
    expect((await engineer.post(`/imports/${ourUpload}/commit`, { logType: 'MS', projectCode: world.ids.p1Code })).status).toBe(202);
    expect(await fingerprint(world)).toEqual(before);
  }, 120_000);

  it('blocks privilege escalation and mass assignment through the user and project bodies', async () => {
    const { engineer, tm, admin } = world.as;
    expect((await engineer.patch(`/users/${world.ids.userIds.engineer}`, { role: 'ADMIN' })).status).toBe(403);
    expect((await tm.post('/users', { email: 'pen-x@innovogroup.com', name: 'X', role: 'ADMIN' })).status).toBe(403);
    const extra = await admin.patch(`/users/${world.ids.targetUser}`, { name: 'T', passwordHash: 'x', mustChangePassword: false, email: 'evil@evil.com' });
    expect(extra.status).toBe(400);
    const project = await admin.patch(`/projects/${world.ids.p1}`, { name: 'Our Tower', code: 'i902', id: world.ids.p2 });
    expect(project.status).toBe(400);
    const me = (await engineer.get('/me')).json as { role: string };
    expect(me.role).toBe('ENGINEER');
    expect(await fingerprint(world)).toEqual(before);
  });
});
