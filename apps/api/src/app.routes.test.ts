import 'reflect-metadata';
import { METHODS } from 'node:http';
import { ENDPOINTS } from '@innovo/contracts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Logger } from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule, toCommonOptions } from './app.module';
import {
  CSRF_HEADER,
  LOGGER,
  PROJECT_ACCESS,
  SESSION_STORE,
  SessionCookies,
  configureApp,
  sha256,
  type ProjectAccess,
  type SessionStore,
} from './common';
import { PrismaService } from './database';
import { FixedClock } from './platform/clock';
import { loadConfig } from './platform/config';

/**
 * Every route the API answers must be in the endpoint registry of packages/contracts (the OpenAPI file and the security
 * attack suites are built from it), or on the short list below with its reason. A route outside both is undocumented
 * and never attacked, so this test fails until it is added to one of them.
 */
const config = loadConfig({
  DATABASE_URL: 'postgresql://app:pw@localhost:5432/submittals',
  SESSION_SECRET: 'a-very-long-random-session-secret-0123456789',
  LOG_LEVEL: 'silent',
  API_DOCS_ENABLED: 'false',
});

interface OffRegistryRoute {
  readonly method: string;
  readonly path: string;
  readonly why: string;
  /** The status without a session (401 unless the route is public on purpose). */
  readonly anonymous: number;
  /** The status for a signed-in viewer (403 when the route needs a permission a viewer does not have). */
  readonly viewer: number;
}

/** Routes outside the registry, each with the reason and its own access check below. */
const OFF_REGISTRY: readonly OffRegistryRoute[] = [
  {
    method: 'get',
    path: '/ready',
    why: 'readiness probe of the container platform; not part of the product API',
    anonymous: 200,
    viewer: 200,
  },
  {
    method: 'post',
    path: '/integrations/sharepoint/check',
    why: 'operations check of the SharePoint connection, run by an admin while setting it up',
    anonymous: 401,
    viewer: 403,
  },
  {
    method: 'put',
    path: '/projects/{projectId}/snapshots/*rest',
    why: 'closed months are read-only: answers 405 to say so',
    anonymous: 401,
    viewer: 405,
  },
  {
    method: 'patch',
    path: '/projects/{projectId}/snapshots/*rest',
    why: 'closed months are read-only: answers 405 to say so',
    anonymous: 401,
    viewer: 405,
  },
  {
    method: 'delete',
    path: '/projects/{projectId}/snapshots/*rest',
    why: 'closed months are read-only: answers 405 to say so',
    anonymous: 401,
    viewer: 405,
  },
];

const VIEWER_TOKEN = 'viewer-session-token';
const viewerSession: SessionStore = {
  findByTokenHash: (hash) =>
    Promise.resolve(
      hash === sha256(VIEWER_TOKEN)
        ? {
            id: 'session-1',
            user: { id: 'u-viewer', email: 'v@innovogroup.com', name: 'Viewer', role: 'VIEWER', status: 'ACTIVE', mustChangePassword: false },
            expiresAt: new Date(Date.now() + 3_600_000),
            createdAt: new Date(),
            lastSeenAt: new Date(),
          }
        : null,
    ),
  extend: () => Promise.resolve(),
};

/** Every project exists and the viewer is a member: the checks below are about permissions, not project scope. */
const everyProject: ProjectAccess = {
  statusOf: () => Promise.resolve('ACTIVE'),
  isMember: () => Promise.resolve(true),
  visibleProjectIds: () => Promise.resolve([]),
};

interface Layer {
  readonly route?: { readonly path: unknown; readonly methods: Readonly<Record<string, boolean>> };
}

/** Express path `/api/projects/:projectId/x` as the registry writes it: `/projects/{projectId}/x`. */
const registryPathOf = (path: string): string => path.replace(/^\/api/, '').replace(/:([A-Za-z]+)/g, '{$1}');

/** The middleware Nest mounts on the bare prefix for every HTTP method (the actor context); no controller answers there. */
const isPrefixMiddleware = (route: NonNullable<Layer['route']>): boolean =>
  route.path === '/api' && METHODS.every((method) => route.methods[method.toLowerCase()] === true);

function routesOf(app: INestApplication): string[] {
  const express = app.getHttpAdapter().getInstance() as { router: { stack: readonly Layer[] } };
  return express.router.stack.flatMap(({ route }) => {
    if (route === undefined || typeof route.path !== 'string' || isPrefixMiddleware(route)) return [];
    const path = registryPathOf(route.path);
    return Object.keys(route.methods).filter((m) => m !== '_all').map((method) => `${method} ${path}`);
  });
}

const key = ({ method, path }: { method: string; path: string }): string => `${method} ${path}`;

describe('every route is in the endpoint registry or on the reasoned list', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.forRoot(config, 'api', { jobsDriver: 'in-memory', clock: new FixedClock(new Date('2026-10-19T08:00:00Z')) })],
    })
      .overrideProvider(PrismaService)
      .useValue({ client: { $queryRaw: () => Promise.resolve([{ '?column?': 1 }]) } })
      .overrideProvider(SESSION_STORE)
      .useValue(viewerSession)
      .overrideProvider(PROJECT_ACCESS)
      .useValue(everyProject)
      .compile();
    app = moduleRef.createNestApplication({ bodyParser: false });
    configureApp(app, toCommonOptions(config), app.get<Logger>(LOGGER), '0.0.0-test');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('the routes the app answers are exactly the registry plus the reasoned list', () => {
    const served = new Set(routesOf(app));
    const expected = new Set([...ENDPOINTS.map(key), ...OFF_REGISTRY.map(key)]);
    expect([...served].filter((route) => !expected.has(route)).sort()).toEqual([]);
    expect([...expected].filter((route) => !served.has(route)).sort()).toEqual([]);
  });

  it('a route on the list is not also in the registry (the list stays short)', () => {
    const registry = new Set(ENDPOINTS.map(key));
    expect(OFF_REGISTRY.filter((route) => registry.has(key(route))).map(key)).toEqual([]);
  });

  const concrete = (path: string): string =>
    `/api${path.replace('{projectId}', '00000000-0000-4000-8000-000000000001').replace('*rest', '2026-09/rows')}`;

  const call = (method: string, path: string) => {
    const agent = request(app.getHttpServer());
    const target = concrete(path);
    if (method === 'post') return agent.post(target);
    if (method === 'put') return agent.put(target);
    if (method === 'patch') return agent.patch(target);
    if (method === 'delete') return agent.delete(target);
    return agent.get(target);
  };

  const asViewer = (method: string, path: string) => {
    const cookies = app.get(SessionCookies);
    const csrf = cookies.csrfTokenFor(sha256(VIEWER_TOKEN));
    return call(method, path)
      .set('cookie', `${cookies.names.session}=${VIEWER_TOKEN}; ${cookies.names.csrf}=${csrf}`)
      .set(CSRF_HEADER, csrf);
  };

  for (const route of OFF_REGISTRY) {
    it(`${route.method.toUpperCase()} ${route.path}: ${String(route.anonymous)} without a session, ${String(route.viewer)} for a viewer`, async () => {
      expect((await call(route.method, route.path)).status).toBe(route.anonymous);
      expect((await asViewer(route.method, route.path)).status).toBe(route.viewer);
    });
  }
});
