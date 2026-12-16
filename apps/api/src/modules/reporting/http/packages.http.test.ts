import { PackageBreakdownSchema, type ProblemDetails } from '@innovo/contracts';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorld, projectOf, row } from '../application/reporting.fixture';
import { as, startReportingApp } from './http-app.fixture';

const world = createWorld();
world.add(projectOf('p1'), [
  row({ submittalRef: 'R-1', location1: 'P01', dateSubmitted: '2026-10-01' }),
  row({ submittalRef: 'R-2', dateSubmitted: '2026-10-01' }),
]);

describe('packages HTTP (ADR-0023)', () => {
  let app: INestApplication;
  const get = (url: string) => request(app.getHttpServer()).get(url).set(as('viewer'));

  beforeAll(async () => {
    app = await startReportingApp(world);
  });
  afterAll(async () => {
    await app.close();
  });

  it('answers the packages of one log, Shop Drawings when none is named, to every reader', async () => {
    const res = await get('/api/projects/p1/packages');
    expect(res.status).toBe(200);
    const body = PackageBreakdownSchema.parse(res.body);
    expect(body.logType).toBe('SD');
    expect(body.packages.map((p) => p.name)).toEqual(['P01', '(not set)']);
    expect((await get('/api/projects/p1/packages?logType=MS')).body).toMatchObject({ hasPackages: false, packages: [] });
  });

  it('refuses two logs, an unknown filter, a project the user cannot see and no session', async () => {
    for (const query of ['logType=SD,MS', 'logType=SD&logType=AB', 'location1=P01'])
      expect((await get(`/api/projects/p1/packages?${query}`)).status, query).toBe(400);
    const missing = await get('/api/projects/p9/packages');
    expect(missing.status).toBe(404);
    expect((missing.body as ProblemDetails).code).toBe('NOT_FOUND');
    expect((await request(app.getHttpServer()).get('/api/projects/p1/packages')).status).toBe(401);
  });
});
