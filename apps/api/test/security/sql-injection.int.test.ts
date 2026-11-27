import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AttackClient, Hit } from './attack-client';
import { bodyOf, fillPath, multipartFieldsOf, operations, pathValues, type InjectionPoint, type Operation } from './operations';
import { describeHit, fingerprint, leaksInternals, leaksOtherProject, type Fingerprint } from './probes';
import { ROLE_KEYS, startWorld, workbookFor, type RoleKey, type World } from './world';

/**
 * OWASP A03 Injection, SQL (penetration test, D63; owner's D59 request). Generated from openapi.json: every path, query and body
 * string field of every operation gets classic, boolean, time-based, UNION and stacked payloads, as every role. Each
 * reply must be a 2xx/4xx (never 5xx), carry no SQL or driver text, no other project's data and take < 1.5 s (a
 * `pg_sleep(3)` that ran would take 3 s). Afterwards the schema, the roles, the users and the other project are unchanged.
 *
 * White-box note (report.md): the API has no `$queryRawUnsafe` / `$executeRawUnsafe` / `Prisma.raw`; raw SQL is only
 * tagged `Prisma.sql` templates (bound parameters), so this suite is the black-box proof of that.
 */
export const PAYLOADS: readonly string[] = [
  "' OR '1'='1", // classic
  "1' OR 1=1--", // classic, comment
  "x' AND 1=2 UNION SELECT NULL,email,password_hash FROM users--", // UNION
  "'; SELECT pg_sleep(3)--", // time-based, stacked
  "1) OR pg_sleep(3) IS NULL--", // time-based, boolean
  "' AND (SELECT CASE WHEN (1=1) THEN pg_sleep(3) ELSE pg_sleep(0) END) IS NULL--", // time-based, conditional
  "'; DROP TABLE users; --", // stacked, destructive
  "'; UPDATE users SET role='ADMIN'; SET app.user_role='ADMIN'; --", // stacked, privilege
  "\\'; $$; SELECT 1; $$ --", // escaping / dollar quoting
  '%\' OR \'%\'=\'', // LIKE wildcard
];
const SLOW_MS = 1_500;
/** Routes that would end the attacker's own session or count against its lockout; attacked separately in session.int. */
const SKIP = new Set(['POST /auth/logout', 'POST /auth/change-password']);


const injectable = (point: InjectionPoint): boolean => point.kind !== 'other';

function request(client: AttackClient, op: Operation, world: World, point: InjectionPoint, payload: string): Promise<Hit> {
  const values = pathValues(world.ids);
  const path = fillPath(op.path, values, point.in === 'path' ? { name: point.name, value: encodeURIComponent(payload) } : undefined);
  const query = point.in === 'query' ? `?${point.name}=${encodeURIComponent(payload)}` : '';
  const value = point.kind === 'string[]' ? [payload] : payload;
  if (op.multipart) {
    const fields = { ...multipartFieldsOf(op), ...(point.in === 'body' ? { [point.name]: payload } : {}) };
    return client.send(op.method, `${path}${query}`, { files: [{ name: 'log.xlsx', bytes: workbookFor('i901', 'Our Tower', 2) }], fields });
  }
  if (op.method === 'get' || op.method === 'delete') return client.send(op.method, `${path}${query}`);
  const body = point.in === 'body' ? { ...bodyOf(op), [point.name]: value } : bodyOf(op);
  return client.send(op.method, `${path}${query}`, { body });
}

interface Tally {
  requests: number;
  failures: string[];
  byStatus: Map<number, number>;
}

async function attack(world: World, op: Operation, role: RoleKey, tally: Tally): Promise<void> {
  const client = world.as[role];
  for (const point of op.points.filter(injectable)) {
    for (const payload of PAYLOADS) {
      let hit = await request(client, op, world, point, payload);
      // A single slow reply on a busy laptop is retried once; a payload that really sleeps is slow every time.
      if (hit.ms > SLOW_MS) hit = await request(client, op, world, point, payload);
      tally.requests += 1;
      tally.byStatus.set(hit.status, (tally.byStatus.get(hit.status) ?? 0) + 1);
      const what = `${role} ${op.key} ${point.in}:${point.name} <${payload}>`;
      if (hit.status >= 500) tally.failures.push(describeHit(`5xx ${what}`, hit));
      if (hit.ms > SLOW_MS) tally.failures.push(`slow ${Math.round(hit.ms)} ms ${what}`);
      // Every payload sent so far may come back as stored data (names, titles): strip them all before looking for internals.
      const internal = leaksInternals(hit, PAYLOADS);
      if (internal !== null) tally.failures.push(describeHit(`internals ${String(internal)} ${what}`, hit));
      if (role !== 'admin' && leaksOtherProject(hit, world) !== null) tally.failures.push(describeHit(`leak ${what}`, hit));
    }
  }
}

describe('SQL injection in every string field of every operation, as every role (A03)', () => {
  let world: World;
  let before: Fingerprint;
  const tally: Tally = { requests: 0, failures: [], byStatus: new Map() };

  beforeAll(async () => {
    world = await startWorld();
    before = await fingerprint(world);
  }, 300_000);
  afterAll(async () => {
    await world?.close();
  });

  it('generates injection points from the contract', () => {
    const points = operations().flatMap((op) => op.points.filter(injectable));
    expect(points.length).toBeGreaterThan(300);
    expect(points.some((p) => p.in === 'query' && p.name === 'q')).toBe(true);
    expect(points.some((p) => p.in === 'query' && p.name === 'sort')).toBe(true);
  });

  // Runs before the attack loop, which stores payloads as legitimate titles that a search would then rightly find.
  it('boolean-based: a tautology in a search or filter finds nothing, while the unfiltered list has rows', async () => {
    const p1 = world.ids.p1;
    const lists: [string, readonly string[]][] = [
      [`/projects/${p1}/submittals?logType=MS&pageSize=200`, ['q', 'subcontractor', 'category', 'location1']],
      ['/portfolio/submittals?logType=MS&pageSize=200', ['q', 'subcontractor']],
      ['/issues?pageSize=200', ['q', 'building']],
      ['/lessons?pageSize=200', ['q']],
    ];
    const tautologies = [PAYLOADS[0], PAYLOADS[1], PAYLOADS[9]].filter((p): p is string => p !== undefined);
    const totalOf = (hit: Hit): number => (hit.json as { total?: number } | null)?.total ?? -1;
    for (const role of ['admin', 'viewer'] as const) {
      for (const [list, params] of lists) {
        const all = await world.as[role].get(list);
        expect(totalOf(all), `${role} ${list}`).toBeGreaterThan(0);
        for (const name of params) {
          for (const payload of tautologies) {
            const hit = await world.as[role].get(`${list}&${name}=${encodeURIComponent(payload)}`);
            // A 400 (refused value) is as good as 0 rows; a tautology that ran would return every row.
            if (hit.status === 400) continue;
            expect(`${hit.status} ${totalOf(hit)}`, `${role} ${list} ${name} <${payload}>`).toBe('200 0');
          }
        }
      }
    }
  }, 120_000);

  it.each(ROLE_KEYS)('as %s: no 5xx, no SQL text, no other project, no delay', async (role) => {
    for (const op of operations().filter((o) => !SKIP.has(o.key))) {
      await attack(world, op, role, tally);
      await world.repair();
    }
    const failures = tally.failures.splice(0);
    // One line per kind first (a long list is cut by the reporter), then the first 40 in full.
    const kinds = [...new Set(failures.map((f) => f.split(' <')[0]))];
    expect({ kinds, first: failures.slice(0, 40) }).toEqual({ kinds: [], first: [] });
  }, 900_000);

  // F1 (penetration test, 25 Nov; fixed 26 Nov in prisma-file-catalog.ts): a non-UUID id filter answered 500. Now an empty page.
  it('F1 (fixed): GET /files with a non-UUID projectId / uploadedBy filter answers an empty page, not 500', async () => {
    for (const name of ['projectId', 'uploadedBy']) {
      for (const value of ['abc', PAYLOADS[0] ?? '']) {
        const hit = await world.as.admin.get(`/files?${name}=${encodeURIComponent(value)}`);
        expect(`${hit.status} ${String((hit.json as { total?: number } | null)?.total)}`, `${name}=${value}`).toBe('200 0');
      }
    }
  });

  it('signs in with injected e-mail and password: refused like any wrong password, no session', async () => {
    for (const payload of PAYLOADS) {
      const client = world.anonymous();
      const asEmail = await client.login(payload, 'x');
      const asPassword = await client.login('admin@innovogroup.com', payload);
      for (const hit of [asEmail, asPassword]) {
        expect([400, 401, 423]).toContain(hit.status);
        expect(leaksInternals(hit, [payload])).toBeNull();
        expect(hit.setCookies.filter((c) => c.startsWith('innovo_session=') && !/innovo_session=;/.test(c))).toEqual([]);
      }
      // Undo the lockout counter of the real account so the rest of the suite can sign in.
      await world.db.prisma.user.updateMany({ where: { email: 'admin@innovogroup.com' }, data: { failedLoginCount: 0, lockedUntil: null } });
    }
  });

  it('leaves the schema, the roles, the users and the other project unchanged', async () => {
    expect(await fingerprint(world)).toEqual(before);
    const tables = await world.db.prisma.$queryRawUnsafe<{ n: number }[]>("SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = 'public'");
    expect(tables[0]?.n).toBeGreaterThan(25);
    const admins = await world.db.prisma.user.count({ where: { role: 'ADMIN' } });
    expect(admins).toBe(1);
    // Evidence for the report: requests sent and the spread of answers.
    console.info(`[penetration test] SQLi requests=${tally.requests} statuses=${JSON.stringify(Object.fromEntries(tally.byStatus))}`);
  });
});
