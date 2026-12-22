import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Logger } from 'pino';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { AppModule } from './app.module';
import { COMMON_OPTIONS, configureApp, LOGGER, PORTFOLIO_GATE, Readiness, SessionCookies, type ConcurrencyGate } from './common';
import { PrismaService } from './database';
import { CLOCK, FixedClock, type Clock } from './platform/clock';
import { APP_CONFIG, loadConfig } from './platform/config';
import { EVENT_BUS, InProcessEventBus } from './platform/events';
import { JOB_QUEUE, JOB_REGISTRY, type ProcessRole } from './platform/jobs';

/** Boots the real composition root without PostgreSQL: in-memory jobs, a stub Prisma client, a fixed clock. */
const config = loadConfig({
  DATABASE_URL: 'postgresql://app:pw@localhost:5432/submittals',
  SESSION_SECRET: 'a-very-long-random-session-secret-0123456789',
  LOG_LEVEL: 'silent',
  API_DOCS_ENABLED: 'false',
});
const clock = new FixedClock(new Date('2026-10-19T08:00:00Z'), 'Asia/Dubai');

const compile = (role: ProcessRole, databaseUp = true) =>
  Test.createTestingModule({ imports: [AppModule.forRoot(config, role, { jobsDriver: 'in-memory', clock })] })
    .overrideProvider(PrismaService)
    .useValue({
      client: {
        $queryRaw: async () => {
          if (!databaseUp) throw new Error('connect ECONNREFUSED');
          return [{ '?column?': 1 }];
        },
      },
    })
    .compile();

const startApi = async (databaseUp = true): Promise<INestApplication> => {
  const nest = (await compile('api', databaseUp)).createNestApplication({ bodyParser: false });
  configureApp(nest, config, nest.get<Logger>(LOGGER), '0.0.0-test');
  await nest.init();
  return nest;
};

describe('AppModule (composition root)', () => {
  let app: INestApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it('starts the API with every module and answers GET /api/health', async () => {
    app = await startApi();
    await request(app.getHttpServer()).get('/api/health').expect(200, { status: 'ok' });
  });

  it('is ready when PostgreSQL and the storage answer', async () => {
    app = await startApi();
    await request(app.getHttpServer()).get('/api/ready').expect(200, { status: 'ok' });
  });

  it('stays live but reports not ready when PostgreSQL does not answer', async () => {
    app = await startApi(false);
    await request(app.getHttpServer()).get('/api/health').expect(200, { status: 'ok' });
    const response = await request(app.getHttpServer()).get('/api/ready');
    expect(response.status).toBe(503);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.body).toMatchObject({ code: 'INTERNAL', detail: 'Not ready: database.' });
    expect(JSON.stringify(response.body)).not.toContain('ECONNREFUSED');
  });

  it('reports not ready while shutting down', async () => {
    app = await startApi();
    app.get(Readiness).markDraining();
    const response = await request(app.getHttpServer()).get('/api/ready');
    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({ detail: 'Not ready: shutting down.' });
  });

  it('gives the shared HTTP layer the configuration itself: its session, cookie and capacity settings', async () => {
    const tuned = loadConfig({
      DATABASE_URL: 'postgresql://app:pw@localhost:5432/submittals',
      SESSION_SECRET: 'a-very-long-random-session-secret-0123456789',
      LOG_LEVEL: 'silent',
      SESSION_COOKIE_SECURE: 'true',
      PORTFOLIO_MAX_CONCURRENT: '1',
      PORTFOLIO_MAX_QUEUED: '0',
    });
    const built = await Test.createTestingModule({ imports: [AppModule.forRoot(tuned, 'api', { jobsDriver: 'in-memory', clock })] })
      .overrideProvider(PrismaService)
      .useValue({ client: {} })
      .compile();
    try {
      expect(built.get(COMMON_OPTIONS)).toBe(tuned);
      // Outside production the cookies keep their plain names, even with Secure cookies.
      expect(built.get(SessionCookies).names).toEqual({ session: 'innovo_session', csrf: 'innovo_csrf' });
      // PORTFOLIO_MAX_CONCURRENT=1 and PORTFOLIO_MAX_QUEUED=0: the second heavy request is refused at once.
      const gate = built.get<ConcurrencyGate>(PORTFOLIO_GATE);
      const release = await gate.acquire();
      await expect(gate.acquire()).rejects.toMatchObject({ reason: 'QUEUE_FULL' });
      release();
    } finally {
      await built.close();
    }
  });

  it('refuses a protected route while no sessions exist (B1 deny-all placeholders)', async () => {
    app = await startApi();
    const response = await request(app.getHttpServer()).get('/api/projects');
    expect([401, 404]).toContain(response.status);
  });

  it('starts the worker context with the same modules and shares one bus, clock and queue', async () => {
    const moduleRef = await compile('worker');
    app = moduleRef.createNestApplication();
    await app.init();

    expect(app.get(APP_CONFIG)).toBe(config);
    expect(app.get<Clock>(CLOCK).today()).toBe('2026-10-19');
    expect(app.get(EVENT_BUS)).toBeInstanceOf(InProcessEventBus);
    expect(app.get(JOB_QUEUE)).toBe(app.get(JOB_REGISTRY));
  });
});
