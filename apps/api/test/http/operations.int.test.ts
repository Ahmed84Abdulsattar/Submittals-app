import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { verify } from '@node-rs/argon2';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createFirstAdmin } from '../../src/database/seed/admin-create';
import { FakeGraphTenant } from '../../src/modules/integrations/sharepoint/infrastructure/graph/fake-graph.fixture';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { startImportingApp } from '../importing/app';
import { adminClient, startTestApp, type TestApp } from './test-app';

const API_ROOT = resolve(import.meta.dirname, '../..');
const TSX = createRequire(import.meta.url).resolve('tsx/cli');

/**
 * Runs the operations CLI from source (`node dist/db.js` in the image). It connects as the migrator / owner role, as in
 * production (ADR-0019), so the tests give it the owner URL.
 */
function cli(args: readonly string[], databaseUrl: string) {
  const run = spawnSync(process.execPath, [TSX, 'src/database/seed/cli.ts', ...args], {
    cwd: API_ROOT,
    encoding: 'utf8',
    timeout: 120_000,
    env: { ...process.env, DATABASE_URL: databaseUrl, ALLOWED_EMAIL_DOMAIN: 'innovogroup.com' },
  });
  return { code: run.status, out: `${run.stdout}${run.stderr}` };
}

/** D58 operations against real PostgreSQL: first-admin bootstrap, migrate command, readiness, SharePoint check. */
describe('operations (PostgreSQL)', () => {
  let db: TestDatabase;

  beforeAll(async () => {
    db = await startTestDatabase();
  });
  afterAll(async () => {
    await db?.stop();
  });
  beforeEach(async () => {
    await db.reset();
  });

  it('creates the first admin once, with a temporary password and an audit entry', async () => {
    const input = { email: ' First.Admin@InnovoGroup.com ', name: 'First Admin', allowedDomain: 'innovogroup.com' };
    const created = await createFirstAdmin(db.prisma, input);
    if (!created.created) throw new Error(`expected a new admin, got ${created.reason}`);
    const user = await db.prisma.user.findUniqueOrThrow({ where: { email: 'first.admin@innovogroup.com' } });
    expect(user).toMatchObject({ role: 'ADMIN', mustChangePassword: true, status: 'ACTIVE', name: 'First Admin' });
    expect(user.passwordHash).not.toContain(created.password);
    expect(await verify(user.passwordHash, created.password)).toBe(true);
    expect(await db.prisma.auditLog.count({ where: { action: 'user.created.cli', entityId: user.id } })).toBe(1);
    expect(await createFirstAdmin(db.prisma, { ...input, email: 'second@innovogroup.com' })).toEqual({
      created: false,
      reason: 'ADMIN_EXISTS',
    });
    expect(await db.prisma.user.count()).toBe(1);
  });

  it('refuses an address outside ALLOWED_EMAIL_DOMAIN or malformed', async () => {
    const base = { name: 'x', allowedDomain: 'innovogroup.com' };
    expect(await createFirstAdmin(db.prisma, { ...base, email: 'a@gmail.com' })).toMatchObject({ reason: 'EMAIL_DOMAIN_NOT_ALLOWED' });
    expect(await createFirstAdmin(db.prisma, { ...base, email: 'not an email' })).toMatchObject({ reason: 'EMAIL_INVALID' });
    expect(await db.prisma.user.count()).toBe(0);
  });

  it('admin:create prints the password once and exits 3 when an admin exists', () => {
    const first = cli(['admin:create', '--email', 'ops@innovogroup.com', '--name', 'Ops'], db.ownerUrl);
    expect(first.code, first.out).toBe(0);
    expect(first.out).toMatch(/password: \S{16,}/);
    expect(first.out).not.toContain(db.ownerUrl);
    const again = cli(['admin:create', '--email', 'other@innovogroup.com'], db.ownerUrl);
    expect(again.code).toBe(3);
    expect(cli(['admin:create'], db.ownerUrl).code).toBe(2);
    expect(cli(['no-such-command'], db.ownerUrl).code).toBe(2);
  });

  it('seed --admin (pnpm db:seed) creates the default first admin once and re-runs as nothing to do', async () => {
    const first = cli(['seed', '--admin'], db.ownerUrl);
    expect(first.code, first.out).toBe(0);
    // scripts/dev/live-stack.mjs reads these two lines.
    expect(/e-mail:\s+(\S+)/.exec(first.out)?.[1]).toBe('admin@innovogroup.com');
    expect(/password:\s+(\S+)/.exec(first.out)?.[1]).toMatch(/^\S{16,}$/);
    expect(await db.prisma.auditLog.count({ where: { action: 'user.created.cli' } })).toBe(1);
    const again = cli(['seed', '--admin'], db.ownerUrl);
    expect(again.code, again.out).toBe(0);
    expect(again.out).not.toMatch(/password:/);
    expect(await db.prisma.user.count()).toBe(1);
  }, 240_000);

  it('migrate applies every migration to an empty database and migrate:status then reports up to date', async () => {
    const admin = new pg.Client({ connectionString: db.ownerUrl });
    await admin.connect();
    const name = `migrate_${Date.now()}`;
    await admin.query(`CREATE DATABASE ${name}`);
    try {
      const url = new URL(db.ownerUrl);
      url.pathname = `/${name}`;
      const deploy = cli(['migrate'], url.toString());
      expect(deploy.code, deploy.out).toBe(0);
      expect(cli(['migrate:status'], url.toString()).code).toBe(0);
    } finally {
      await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      await admin.end();
    }
    // The Prisma CLI is slow to start on a small machine: two runs.
  }, 300_000);

  it('never stores a client-sent X-Forwarded-For as the sign-in address (security review H1c)', async () => {
    const attemptIp = async (env: Record<string, string>, email: string) => {
      const app = await startImportingApp(db.url, env);
      try {
        const reply = await request(app.app.getHttpServer())
          .post('/api/auth/login')
          .set('x-forwarded-for', '203.0.113.7, 198.51.100.20')
          .send({ email, password: 'wrong-password-123' });
        expect(reply.status).toBe(401);
      } finally {
        await app.close();
      }
      return (await db.prisma.loginAttempt.findFirstOrThrow({ where: { email } })).ip;
    };
    // No trusted proxy: the socket peer, never a header value.
    const direct = await attemptIp({}, 'direct@innovogroup.com');
    expect(direct).not.toBe('203.0.113.7');
    expect(direct).not.toBe('198.51.100.20');
    // The Azure form (trusted proxy addresses): the first address outside them, i.e. what the trusted proxy appended.
    expect(await attemptIp({ TRUST_PROXY: 'loopback' }, 'proxied@innovogroup.com')).toBe('198.51.100.20');
  });

  it('GET /api/ready answers 200 with PostgreSQL and the storage up', async () => {
    const app = await startTestApp(db.url);
    try {
      expect(await app.client().get('/ready')).toMatchObject({ status: 200, body: { status: 'ok' } });
      expect(await app.client().get('/health')).toMatchObject({ status: 200, body: { status: 'ok' } });
    } finally {
      await app.close();
    }
  });

  it('POST /api/integrations/sharepoint/check reports each step for an admin only', async () => {
    const tenant = new FakeGraphTenant();
    tenant.put('AB', 'i128 AB log.xlsx', new Uint8Array([1]));
    const env = {
      SHAREPOINT_ENABLED: 'true',
      SHAREPOINT_AUTH: 'app',
      SHAREPOINT_TENANT_ID: tenant.tenantId,
      SHAREPOINT_CLIENT_ID: tenant.clientId,
      SHAREPOINT_CLIENT_SECRET: 'client-secret',
      SHAREPOINT_SITE_URL: tenant.siteUrl,
      SHAREPOINT_SD_FOLDER: tenant.folderPaths.SD,
      SHAREPOINT_MS_FOLDER: tenant.folderPaths.MS,
      SHAREPOINT_AB_FOLDER: tenant.folderPaths.AB,
    };
    const app: TestApp = await startImportingApp(db.url, env, tenant.fetch);
    try {
      const admin = await adminClient(app, db.prisma);
      const reply = await admin.post('/integrations/sharepoint/check');
      expect(reply.status).toBe(200);
      expect(reply.body).toMatchObject({ ok: true, auth: 'app' });
      const steps = (reply.body as { steps: { step: string; logType?: string; workbooks?: number }[] }).steps;
      expect(steps.map((s) => s.logType ?? s.step)).toEqual(['token', 'site', 'library', 'SD', 'MS', 'AB']);
      expect(steps.find((s) => s.logType === 'AB')?.workbooks).toBe(1);
      expect(JSON.stringify(reply.body)).not.toContain('client-secret');
      expect((await app.client().post('/integrations/sharepoint/check')).status).toBe(401);
    } finally {
      await app.close();
    }
  });
});
