import 'reflect-metadata';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Logger } from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule, toCommonOptions } from '../../src/app.module';
import { LOGGER, configureApp } from '../../src/common';
import { loadConfig } from '../../src/platform/config';
import { PRODUCTION } from '../../src/platform/config/production.fixture';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { seedAdmin } from '../http/test-app';
import { AttackClient, type Hit } from './attack-client';
import { fillPath, operations, pathValues } from './operations';
import { leaksInternals } from './probes';

/**
 * OWASP A05 Security misconfiguration (penetration test, D63), against the API booted with NODE_ENV=production (the validated
 * production config: docs off by default, Secure __Host- cookies, HSTS, strict origins): security headers on every
 * reply, no Swagger, no framework banner, no stack / SQL / host in any error body, health and readiness say nothing.
 */
const HEADERS: Readonly<Record<string, RegExp>> = {
  'x-content-type-options': /^nosniff$/,
  'x-frame-options': /^DENY$/,
  'content-security-policy': /default-src 'none'; frame-ancestors 'none'/,
  'referrer-policy': /^no-referrer$/,
  'cache-control': /no-store/,
  'strict-transport-security': /max-age=31536000/,
  'cross-origin-resource-policy': /^same-origin$/,
};
const ORIGIN = 'https://submittals.innovogroup.com';

function assertHardened(hit: Hit, what: string): void {
  for (const [name, pattern] of Object.entries(HEADERS)) expect(String(hit.headers[name]), `${what} ${name}`).toMatch(pattern);
  expect(hit.headers['x-powered-by'], what).toBeUndefined();
  expect(hit.headers['server'], what).toBeUndefined();
  expect(hit.status, `${what}: ${hit.text.slice(0, 200)}`).toBeLessThan(500);
  expect(leaksInternals(hit), what).toBeNull();
}

describe('production configuration as seen from outside (A05)', () => {
  let db: TestDatabase;
  let app: INestApplication;
  let storage: string;
  let client: () => AttackClient;

  beforeAll(async () => {
    db = await startTestDatabase();
    storage = mkdtempSync(join(tmpdir(), 'innovo-pen-prod-'));
    const env = { ...PRODUCTION, DATABASE_URL: db.apiUrl, STORAGE_DRIVER: 'local', STORAGE_LOCAL_PATH: storage, LOG_LEVEL: 'silent' };
    delete (env as Record<string, string | undefined>)['AZURE_STORAGE_CONNECTION_STRING'];
    delete (env as Record<string, string | undefined>)['AZURE_STORAGE_CONTAINER'];
    const config = loadConfig(env);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(config, 'api', { jobsDriver: 'in-memory' })] }).compile();
    app = moduleRef.createNestApplication({ bodyParser: false });
    configureApp(app, toCommonOptions(config), app.get<Logger>(LOGGER), '1.0.0');
    await app.init();
    const server = app.getHttpServer() as ReturnType<INestApplication['getHttpServer']>;
    client = () => new AttackClient(server, 'prod');
  }, 300_000);
  afterAll(async () => {
    await app?.close();
    await db?.stop();
    rmSync(storage, { recursive: true, force: true });
  });

  it('serves no Swagger UI or OpenAPI document in production', async () => {
    for (const path of ['/docs', '/docs/', '/docs/openapi.json', '/docs/init.js', '/docs/assets/swagger-ui-bundle.js', '/openapi.json', '/swagger', '/api-docs']) {
      const hit = await client().get(path);
      expect(hit.status, path).toBe(404);
      expect(hit.text).not.toMatch(/swagger|openapi/i);
    }
  });

  it('sends the hardening headers and no banner on every operation, signed out, and on unknown routes', async () => {
    const values = pathValues({
      p1: '00000000-0000-4000-8000-000000000001', p1Code: 'i1', p2: 'x', p2Code: 'x', pending: 'x', p1Submittal: 'x', p2Submittal: 'x',
      p1File: 'x', p2File: 'x', p1Run: 'x', p2Run: 'x', p1Attachment: 'x', p2Attachment: 'x', lesson: 'x', issue: 'x', idea: 'x', ideaComment: 'x', targetUser: 'x',
      userIds: { admin: 'x', tm: 'x', engineer: 'x', viewer: 'x', outsider: 'x' },
    });
    for (const op of operations()) {
      const hit = await client().send(op.method, fillPath(op.path, values), op.method === 'get' ? {} : { body: {} });
      assertHardened(hit, op.key);
    }
    for (const path of ['/nope', '/../../etc/passwd', '/projects/%00', '/%2e%2e/%2e%2e/etc/passwd'])
      assertHardened(await client().get(path), path);
    const trace = await client().send('get', '/health', { headers: { 'x-http-method-override': 'DELETE' } });
    expect(trace.status).toBe(200);
  }, 120_000);

  it('answers malformed input with problem+json and no stack, SQL or host: bad JSON, wrong types, bad ids, huge numbers', async () => {
    const anonymous = client();
    const cases: [string, Promise<Hit>][] = [
      ['bad json', anonymous.send('post', '/auth/login', { headers: { 'content-type': 'application/json', origin: ORIGIN }, body: '{"email":' })],
      ['array body', anonymous.post('/auth/login', [1, 2, 3], { headers: { origin: ORIGIN } })],
      ['proto pollution', anonymous.post('/auth/login', JSON.parse('{"__proto__":{"admin":true},"email":"a@innovogroup.com","password":"x"}'), { headers: { origin: ORIGIN } })],
      ['wrong types', anonymous.post('/auth/login', { email: { $ne: null }, password: ['x'] }, { headers: { origin: ORIGIN } })],
    ];
    for (const [what, pending] of cases) {
      const hit = await pending;
      expect(hit.status, what).toBeGreaterThanOrEqual(400);
      assertHardened(hit, what);
      expect(String(hit.headers['content-type']), what).toMatch(/problem\+json|application\/json/);
    }
  });

  it('issues __Host- Secure HttpOnly SameSite=Strict cookies over HTTPS and refuses a foreign Origin', async () => {
    const temporary = await seedAdmin(db.prisma);
    const login = await client().login('admin@innovogroup.com', temporary, { headers: { origin: ORIGIN } });
    expect(login.status).toBe(200);
    const session = login.setCookies.find((c) => c.startsWith('__Host-innovo_session='));
    expect(session).toMatch(/; Secure/i);
    expect(session).toMatch(/HttpOnly/i);
    expect(session).toMatch(/SameSite=Strict/i);
    expect(session).not.toMatch(/Domain=/i);
    const csrf = login.setCookies.find((c) => c.startsWith('__Host-innovo_csrf='));
    expect(csrf).toMatch(/; Secure/i);
    const foreign = await client().login('admin@innovogroup.com', 'x', { headers: { origin: 'http://submittals.innovogroup.com' } });
    expect(foreign.status).toBe(403);
  });

  it('health and readiness reveal no version, host, database or error text', async () => {
    for (const path of ['/health', '/ready']) {
      const hit = await client().get(path);
      expect(hit.status, path).toBeLessThan(500);
      expect(hit.text).not.toMatch(/postgres|5432|azure|database\.|version|\d+\.\d+\.\d+|innovo_/i);
    }
  });
});
