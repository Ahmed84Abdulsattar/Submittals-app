import {
  CreateCommentSchema,
  submittalQueryFromParams,
  type ProblemDetails,
} from '@innovo/contracts';
import {
  Body,
  Controller,
  Get,
  Inject,
  Module,
  Post,
  Query,
  type INestApplication,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Auth, Public, RequirePermission } from '../auth/decorators';
import {
  PROJECT_ACCESS,
  SESSION_STORE,
  type ProjectAccess,
  type SessionStore,
  type SessionUser,
} from '../auth/ports';
import type { RequestAuth } from '../auth/request-auth';
import {
  CSRF_COOKIE,
  CSRF_HEADER,
  SESSION_COOKIE,
  SessionCookies,
  sha256,
} from '../auth/session-cookie';
import { CommonModule } from '../common.module';
import { createLogger } from '../logging/logger';
import type { CommonOptions } from '../options';
import { ZodBody, ZodQuery } from '../validation/zod-pipes';
import { configureApp } from './configure-app';
import { DomainErrorProbe } from './common.http.fixture';

const options: CommonOptions = {
  nodeEnv: 'test',
  cookieSecure: true,
  sessionIdleMinutes: 30,
  csrfSecret: 'y'.repeat(32),
  allowedOrigins: [],
  docsEnabled: true,
  logLevel: 'silent',
};

const user = (role: SessionUser['role']): SessionUser => ({
  id: `u-${role}`,
  email: `${role}@innovogroup.com`,
  name: role,
  role,
  status: 'ACTIVE',
  mustChangePassword: false,
});
const SESSIONS = new Map([
  ['admin-token', user('ADMIN')],
  ['viewer-token', user('VIEWER')],
  ['engineer-token', user('ENGINEER')],
]);

const sessionStore: SessionStore = {
  findByTokenHash: (hash) => {
    for (const [token, u] of SESSIONS)
      if (sha256(token) === hash)
        return Promise.resolve({
          id: token,
          user: u,
          expiresAt: new Date(Date.now() + 600_000),
          createdAt: new Date(),
          lastSeenAt: new Date(),
        });
    return Promise.resolve(null);
  },
  extend: () => Promise.resolve(),
};
const projectAccess: ProjectAccess = {
  statusOf: (id) => Promise.resolve(id === 'p1' ? 'ACTIVE' : id === 'pending' ? 'PENDING' : null),
  isMember: (userId) => Promise.resolve(userId !== 'u-VIEWER'),
  visibleProjectIds: () => Promise.resolve(['p1']),
};

@Controller()
class ProbeController {
  constructor(@Inject(DomainErrorProbe) private readonly probe: DomainErrorProbe) {}

  @Public()
  @Get('open')
  open(): { ok: true } {
    return { ok: true };
  }

  @RequirePermission('submittals:read')
  @Get('projects/:projectId/things')
  things(
    @Auth() auth: RequestAuth,
    @Query(new ZodQuery(submittalQueryFromParams)) q: { page?: number },
  ) {
    return { projectId: auth.projectId, page: q.page ?? 1 };
  }

  @RequirePermission('comments:write')
  @Post('projects/:projectId/comments')
  comment(@Body(new ZodBody(CreateCommentSchema)) body: { body: string }) {
    return { echoed: body.body };
  }

  @RequirePermission('submittals:read')
  @Get('boom/domain')
  domain(): never {
    return this.probe.throwDomain();
  }

  @RequirePermission('submittals:read')
  @Get('boom/internal')
  internal(): never {
    return this.probe.throwUnknown();
  }

  @Get('undeclared')
  undeclared(): { ok: true } {
    return { ok: true };
  }
}

@Module({
  providers: [
    DomainErrorProbe,
    { provide: SESSION_STORE, useValue: sessionStore },
    { provide: PROJECT_ACCESS, useValue: projectAccess },
  ],
  exports: [SESSION_STORE, PROJECT_ACCESS],
})
class PortsModule {}

@Module({
  imports: [CommonModule.forRoot(options, [PortsModule])],
  controllers: [ProbeController],
  providers: [DomainErrorProbe],
})
class TestAppModule {}

function auth(token: string, write = false): Record<string, string> {
  const csrf = new SessionCookies(options).csrfTokenFor(sha256(token));
  const headers: Record<string, string> = {
    cookie: `${SESSION_COOKIE}=${token}; ${CSRF_COOKIE}=${csrf}`,
  };
  if (write) headers[CSRF_HEADER] = csrf;
  return headers;
}

describe('shared HTTP layer', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [TestAppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app, options, createLogger(options), '0.0.0-test');
    await app.init();
  });
  afterAll(async () => {
    await app.close();
  });

  it('serves GET /api/health without a session', async () => {
    const res = await request(app.getHttpServer()).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('echoes a sane client request id and replaces a hostile one', async () => {
    const good = await request(app.getHttpServer())
      .get('/api/open')
      .set('x-request-id', 'abc-12345678');
    expect(good.headers['x-request-id']).toBe('abc-12345678');
    const bad = await request(app.getHttpServer()).get('/api/open').set('x-request-id', 'a b\tc');
    expect(bad.headers['x-request-id']).not.toBe('a b\tc');
  });

  it('answers 401 problem+json without a session', async () => {
    const res = await request(app.getHttpServer()).get('/api/projects/p1/things');
    expect(res.status).toBe(401);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect((res.body as ProblemDetails).code).toBe('UNAUTHENTICATED');
  });

  it('scopes by project: member 200, non-member and pending and unknown 404', async () => {
    const ok = await request(app.getHttpServer())
      .get('/api/projects/p1/things?page=2')
      .set(auth('engineer-token'));
    expect(ok.body).toEqual({ projectId: 'p1', page: 2 });
    for (const id of ['pending', 'nope'])
      expect(
        (
          await request(app.getHttpServer())
            .get(`/api/projects/${id}/things`)
            .set(auth('engineer-token'))
        ).status,
      ).toBe(404);
    expect(
      (await request(app.getHttpServer()).get('/api/projects/p1/things').set(auth('viewer-token')))
        .status,
    ).toBe(404);
    expect(
      (
        await request(app.getHttpServer())
          .get('/api/projects/pending/things')
          .set(auth('admin-token'))
      ).status,
    ).toBe(200);
  });

  it('validates queries and bodies into 400 VALIDATION_FAILED with paths', async () => {
    const query = await request(app.getHttpServer())
      .get('/api/projects/p1/things?bogus=1')
      .set(auth('engineer-token'));
    expect(query.status).toBe(400);
    const body = await request(app.getHttpServer())
      .post('/api/projects/p1/comments')
      .set(auth('engineer-token', true))
      .send({ body: '' });
    expect(body.status).toBe(400);
    expect((body.body as ProblemDetails).errors?.[0]?.path).toBe('body');
  });

  it('requires the CSRF token on writes and the permission', async () => {
    const noCsrf = await request(app.getHttpServer())
      .post('/api/projects/p1/comments')
      .set(auth('engineer-token'))
      .send({ body: 'hi' });
    expect(noCsrf.status).toBe(403);
    const ok = await request(app.getHttpServer())
      .post('/api/projects/p1/comments')
      .set(auth('engineer-token', true))
      .send({ body: 'hi' });
    expect(ok.status).toBe(201);
    const viewer = await request(app.getHttpServer())
      .post('/api/projects/p1/comments')
      .set(auth('viewer-token', true))
      .send({ body: 'hi' });
    expect((viewer.body as ProblemDetails).code).toBe('FORBIDDEN');
  });

  it('maps domain errors and hides unknown failures', async () => {
    const domain = await request(app.getHttpServer())
      .get('/api/boom/domain')
      .set(auth('engineer-token'));
    expect(domain.status).toBe(409);
    expect((domain.body as ProblemDetails).errors?.[0]?.code).toBe('MONTH_ALREADY_CLOSED');
    const internal = await request(app.getHttpServer())
      .get('/api/boom/internal')
      .set(auth('engineer-token'));
    expect(internal.status).toBe(500);
    expect(JSON.stringify(internal.body)).not.toContain('database password');
  });

  it('refuses a route with no declared access and answers unknown routes as problem+json', async () => {
    const undeclared = await request(app.getHttpServer())
      .get('/api/undeclared')
      .set(auth('admin-token'));
    expect(undeclared.status).toBe(403);
    const unknown = await request(app.getHttpServer()).get('/api/zzz').set(auth('admin-token'));
    expect(unknown.status).toBe(404);
    expect(unknown.headers['content-type']).toContain('application/problem+json');
  });

  it('serves the OpenAPI document and Swagger UI', async () => {
    const doc = await request(app.getHttpServer()).get('/api/docs/openapi.json');
    expect(doc.status).toBe(200);
    expect((doc.body as { openapi: string }).openapi).toBe('3.1.0');
    const page = await request(app.getHttpServer()).get('/api/docs');
    expect(page.status).toBe(200);
    expect(page.headers['content-security-policy']).toContain("script-src 'self'");
    expect(
      (await request(app.getHttpServer()).get('/api/docs/assets/swagger-ui-bundle.js')).status,
    ).toBe(200);
  });
});
