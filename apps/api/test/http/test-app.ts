import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Logger } from 'pino';
import request from 'supertest';
import { AppModule, toCommonOptions } from '../../src/app.module';
import { LOGGER, configureApp } from '../../src/common';
import { createFirstAdmin } from '../../src/database/seed/admin-create';
import type { PrismaClient } from '../../src/database';
import { loadConfig } from '../../src/platform/config';

export interface TestApp {
  readonly app: INestApplication;
  /** A signed-out client; `login` makes it a signed-in one. */
  client(): TestClient;
  close(): Promise<void>;
}

export interface Reply {
  readonly status: number;
  readonly body: unknown;
}

/** One browser: keeps the session and CSRF cookies and echoes the CSRF token on writes, like the web client. */
export class TestClient {
  private readonly cookies = new Map<string, string>();
  /** When set, writes send this CSRF header instead of the cookie value (`null`: no header), to test the refusal. */
  private csrfOverride: string | null | undefined;

  constructor(private readonly server: ReturnType<INestApplication['getHttpServer']>) {}

  async send(method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, body?: unknown): Promise<Reply> {
    const req = request(this.server)[method](`/api${path}`);
    const cookie = [...this.cookies].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ');
    if (cookie !== '') void req.set('Cookie', cookie);
    const csrf = this.csrfOverride === undefined ? this.cookies.get('innovo_csrf') : this.csrfOverride;
    if (method !== 'get' && csrf !== undefined && csrf !== null) void req.set('x-csrf-token', csrf);
    if (body !== undefined) void req.send(body as object);
    const res = await req;
    this.capture(res.headers['set-cookie']);
    return { status: res.status, body: res.body };
  }

  get = (path: string) => this.send('get', path);
  post = (path: string, body?: unknown) => this.send('post', path, body ?? {});
  put = (path: string, body: unknown) => this.send('put', path, body);
  patch = (path: string, body: unknown) => this.send('patch', path, body);
  delete = (path: string) => this.send('delete', path);

  /** Sends a stale (`'stale-token'`) or no (`null`) CSRF header on the next writes, as after a SESSION_SECRET change. */
  useCsrf(token: string | null): this {
    this.csrfOverride = token;
    return this;
  }

  async login(email: string, password: string): Promise<Reply> {
    return this.post('/auth/login', { email, password });
  }

  private capture(header: unknown): void {
    if (!Array.isArray(header)) return;
    for (const line of header as string[]) {
      const [pair = ''] = line.split(';');
      const index = pair.indexOf('=');
      const name = pair.slice(0, index).trim();
      const value = decodeURIComponent(pair.slice(index + 1).trim());
      if (value === '') this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }
}

export async function startTestApp(databaseUrl: string): Promise<TestApp> {
  const config = loadConfig({
    DATABASE_URL: databaseUrl,
    SESSION_SECRET: 'a-very-long-random-session-secret-0123456789',
    LOG_LEVEL: 'silent',
    API_DOCS_ENABLED: 'false',
    // Every integration client signs in from one address (127.0.0.1): the per-address sign-in limit (D58, default 100
    // per 15 min) would answer 429 mid-file. The limiter has its own test (hardening.http.test.ts); production keeps 100.
    LOGIN_RATE_LIMIT_PER_IP: '10000',
  });
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule.forRoot(config, 'api', { jobsDriver: 'in-memory' })],
  }).compile();
  const app = moduleRef.createNestApplication({ bodyParser: false });
  configureApp(app, toCommonOptions(config), app.get<Logger>(LOGGER), '0.0.0-test');
  await app.init();
  const server = app.getHttpServer() as ReturnType<INestApplication['getHttpServer']>;
  return { app, client: () => new TestClient(server), close: () => app.close() };
}

/** Creates the first admin (as the database CLI does) and returns the generated temporary password. */
export async function seedAdmin(prisma: PrismaClient, email = 'admin@innovogroup.com'): Promise<string> {
  const result = await createFirstAdmin(prisma, { email, name: 'Test Admin', allowedDomain: 'innovogroup.com' });
  if (!result.created) throw new Error(`no first admin: ${result.reason}`);
  return result.password;
}

export const NEW_PASSWORD = 'A-new-password-for-tests-1';

/** Signs the admin in and replaces the temporary password so the session may use every route. */
export async function adminClient(testApp: TestApp, prisma: PrismaClient): Promise<TestClient> {
  const temporary = await seedAdmin(prisma);
  const client = testApp.client();
  await client.login('admin@innovogroup.com', temporary);
  await client.post('/auth/change-password', { currentPassword: temporary, newPassword: NEW_PASSWORD });
  return client;
}
