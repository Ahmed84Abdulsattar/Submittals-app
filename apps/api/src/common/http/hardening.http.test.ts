import type { Server } from 'node:http';
import type { ProblemDetails } from '@innovo/contracts';
import { Body, Controller, HttpCode, Inject, Module, Post, Res, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Response } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Public } from '../auth/decorators';
import { FixedWindowLimiter } from '../auth/login-rate-limit';
import { PROJECT_ACCESS, SESSION_STORE } from '../auth/ports';
import { SessionCookies, cookieNames } from '../auth/session-cookie';
import { CommonModule } from '../common.module';
import { createLogger } from '../logging/logger';
import type { CommonOptions } from '../options';
import { REQUEST_TIMEOUT_MS, configureApp } from './configure-app';

/** D58 hardening of the shared HTTP layer: headers, body limits, errors without internals, sign-in rate limit, cookies. */
const options: CommonOptions = {
  nodeEnv: 'production',
  cookieSecure: true,
  hostPrefixedCookies: true,
  sessionIdleMinutes: 30,
  csrfSecret: 'z'.repeat(32),
  allowedOrigins: ['https://submittals.example.com'],
  docsEnabled: false,
  logLevel: 'silent',
  loginRateLimitPerIp: 3,
};

@Controller('auth')
class FakeAuthController {
  constructor(@Inject(SessionCookies) private readonly cookies: SessionCookies) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  login(@Body() _body: unknown, @Res({ passthrough: true }) response: Response): { ok: true } {
    this.cookies.issue(response, 'token-1');
    return { ok: true };
  }

  @Public()
  @Post('echo')
  @HttpCode(200)
  echo(@Body() body: unknown): unknown {
    return body;
  }
}

const deny = { findByTokenHash: () => Promise.resolve(null), extend: () => Promise.resolve() };
const noProjects = {
  statusOf: () => Promise.resolve(null),
  isMember: () => Promise.resolve(false),
  visibleProjectIds: () => Promise.resolve([]),
};

@Module({
  providers: [
    { provide: SESSION_STORE, useValue: deny },
    { provide: PROJECT_ACCESS, useValue: noProjects },
  ],
  exports: [SESSION_STORE, PROJECT_ACCESS],
})
class PortsModule {}

@Module({ imports: [CommonModule.forRoot(options, [PortsModule])], controllers: [FakeAuthController] })
class HardeningModule {}

describe('HTTP hardening (D58)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [HardeningModule] }).compile();
    app = moduleRef.createNestApplication({ bodyParser: false });
    configureApp(app, options, createLogger(options), '0.0.0-test');
    await app.init();
  });
  afterAll(async () => {
    await app.close();
  });

  it('sends the security headers and HSTS behind HTTPS', async () => {
    const res = await request(app.getHttpServer()).get('/api/health');
    expect(res.headers).toMatchObject({
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'referrer-policy': 'no-referrer',
      'cross-origin-opener-policy': 'same-origin',
      'cross-origin-resource-policy': 'same-origin',
      'x-permitted-cross-domain-policies': 'none',
      'strict-transport-security': 'max-age=31536000; includeSubDomains',
      'cache-control': 'no-store',
    });
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('answers a body over 1 MB with 413 problem+json', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/echo')
      .set('content-type', 'application/json')
      .send(JSON.stringify({ text: 'x'.repeat(1_100_000) }));
    expect(res.status).toBe(413);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect((res.body as ProblemDetails).code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('answers malformed JSON with 400 and no stack trace', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/echo')
      .set('content-type', 'application/json')
      .send('{"broken": ');
    expect(res.status).toBe(400);
    expect((res.body as ProblemDetails).code).toBe('VALIDATION_FAILED');
    expect(JSON.stringify(res.body)).not.toMatch(/node_modules|at .+\(.+:\d+:\d+\)/);
  });

  it('issues __Host- prefixed Secure cookies in production', async () => {
    const res = await request(app.getHttpServer()).post('/api/auth/login').set('x-forwarded-for', '10.9.9.9').send({});
    const cookies = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    expect(cookies.some((c) => c.startsWith('__Host-innovo_session=') && /HttpOnly/i.test(c))).toBe(true);
    expect(cookies.some((c) => c.startsWith('__Host-innovo_csrf='))).toBe(true);
    for (const cookie of cookies) {
      expect(cookie).toMatch(/; Secure/i);
      expect(cookie).toMatch(/; Path=\//);
      expect(cookie).toMatch(/SameSite=Strict/i);
      expect(cookie).not.toMatch(/Domain=/i);
    }
    expect(cookieNames({ cookieSecure: false, hostPrefixedCookies: true })).toEqual({
      session: 'innovo_session',
      csrf: 'innovo_csrf',
    });
  });

  it('limits sign-in attempts per address with 429 and Retry-After', async () => {
    const attempt = () => request(app.getHttpServer()).post('/api/auth/login').send({});
    // The cookie test above used one attempt of the same (loopback) address.
    for (let i = 0; i < 2; i += 1) expect((await attempt()).status).toBe(200);
    const refused = await attempt();
    expect(refused.status).toBe(429);
    expect(refused.headers['content-type']).toContain('application/problem+json');
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
    expect((refused.body as ProblemDetails).code).toBe('TOO_MANY_REQUESTS');
    // Other routes are not limited.
    expect((await request(app.getHttpServer()).post('/api/auth/echo').send({ a: 1 })).status).toBe(200);
  });

  it('cuts off a request whose body has not arrived after 120 s, so a slow body cannot hold an upload slot for long', () => {
    expect(REQUEST_TIMEOUT_MS).toBe(120_000);
    expect((app.getHttpServer() as Server).requestTimeout).toBe(REQUEST_TIMEOUT_MS);
  });
});

describe('the sign-in rate limit and the routes ignore no path spelling', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [HardeningModule] }).compile();
    app = moduleRef.createNestApplication({ bodyParser: false });
    configureApp(app, options, createLogger(options), '0.0.0-test');
    await app.init();
  });
  afterAll(async () => {
    await app.close();
  });

  it('routes are case-sensitive and every spelling of the sign-in path counts against the address', async () => {
    const post = (path: string) => request(app.getHttpServer()).post(path).send({});
    // Another spelling no longer reaches the sign-in handler ...
    expect((await post('/api/auth/LOGIN')).status).toBe(404);
    expect((await post('/api/auth/Login/')).status).toBe(404);
    expect((await post('/API/AUTH/CHANGE-PASSWORD')).status).toBe(404);
    // ... and is still counted: the limit of 3 is reached, the next attempt is refused whatever its case.
    const refused = await post('/api/auth/login');
    expect(refused.status).toBe(429);
    expect((await post('/api/auth/lOgIn')).status).toBe(429);
  });
});

describe('FixedWindowLimiter', () => {
  it('counts per key, refuses over the limit and opens again after the window', () => {
    let now = 0;
    const limiter = new FixedWindowLimiter(2, 60_000, () => now);
    expect(limiter.take('a')).toBeNull();
    expect(limiter.take('a')).toBeNull();
    expect(limiter.take('a')).toBe(60);
    expect(limiter.take('b')).toBeNull();
    now = 30_000;
    expect(limiter.take('a')).toBe(30);
    now = 60_000;
    expect(limiter.take('a')).toBeNull();
  });

  it('keeps its memory bounded', () => {
    const limiter = new FixedWindowLimiter(1, 60_000, () => 0);
    for (let i = 0; i < 10_050; i += 1) limiter.take(`k${i}`);
    expect(limiter.size).toBeLessThanOrEqual(10_000);
  });
});
