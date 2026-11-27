import { SubcontractorDirectorySchema, SubcontractorProfileSchema, type ProblemDetails } from '@innovo/contracts';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorld, must, projectOf } from '../application/reporting.fixture';
import { as, startReportingApp } from './http-app.fixture';

/** The key of the blank subcontractor: listed in the directory, no page. */
const NONE = '(none)';

const world = createWorld();
world.add(projectOf('p1'));
world.add(projectOf('p2'));

describe('subcontractors HTTP (D42)', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await startReportingApp(world);
  });
  afterAll(async () => {
    await app.close();
  });

  it('lists the subcontractors of one log type across the visible projects', async () => {
    const res = await http().get('/api/portfolio/subcontractors?logType=MS').set(as('viewer'));
    expect(res.status).toBe(200);
    const { items } = SubcontractorDirectorySchema.parse(res.body);
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((s) => s.projectCount === 2)).toBe(true);
    const sd = SubcontractorDirectorySchema.parse((await http().get('/api/portfolio/subcontractors').set(as('viewer'))).body);
    expect(sd.items).toEqual([]);
    expect((await http().get('/api/portfolio/subcontractors?subcontractor=x').set(as('viewer'))).status).toBe(400);
    expect((await http().get('/api/portfolio/subcontractors')).status).toBe(401);
  });

  it('answers one subcontractor: per-project figures side by side and monthly history', async () => {
    const { items } = SubcontractorDirectorySchema.parse(
      (await http().get('/api/portfolio/subcontractors?logType=MS').set(as('viewer'))).body,
    );
    const first = must(items.find((s) => s.key !== NONE));
    const res = await http().get(`/api/portfolio/subcontractors/${encodeURIComponent(first.key)}?logType=MS`).set(as('viewer'));
    expect(res.status).toBe(200);
    const profile = SubcontractorProfileSchema.parse(res.body);
    expect(profile).toMatchObject({ key: first.key, name: first.name, logType: 'MS' });
    expect(profile.projects.map((p) => p.code).sort()).toEqual(['P1', 'P2']);
    expect(profile.totals.total).toBe(first.total);
    expect(profile.monthlyProgress.months).toHaveLength(12);
    expect(profile.progressByProject.map((p) => p.projectId)).toEqual(profile.projects.map((p) => p.projectId));
    const narrowed = await http().get(`/api/portfolio/subcontractors/${first.key}?logType=MS&projectIds=p2`).set(as('viewer'));
    expect(SubcontractorProfileSchema.parse(narrowed.body).projects.map((p) => p.projectId)).toEqual(['p2']);
  });

  it('answers 404 for an unknown key, for the blank subcontractor and for a log they have no rows in', async () => {
    const { items } = SubcontractorDirectorySchema.parse(
      (await http().get('/api/portfolio/subcontractors?logType=MS').set(as('viewer'))).body,
    );
    const known = must(items.find((s) => s.key !== NONE)).key;
    for (const url of [
      '/api/portfolio/subcontractors/nobody?logType=MS',
      `/api/portfolio/subcontractors/${encodeURIComponent(NONE)}?logType=MS`,
      `/api/portfolio/subcontractors/${known}?logType=AB`,
    ]) {
      const res = await http().get(url).set(as('viewer'));
      expect(res.status, url).toBe(404);
      expect((res.body as ProblemDetails).code).toBe('NOT_FOUND');
    }
  });
});
