import { SubcontractorDirectorySchema, SubcontractorLogsSchema, SubcontractorProfileSchema, type ProblemDetails } from '@innovo/contracts';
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

  it('answers how they perform next to the whole log, and their three logs side by side without a total', async () => {
    const { items } = SubcontractorDirectorySchema.parse(
      (await http().get('/api/portfolio/subcontractors?logType=MS').set(as('viewer'))).body,
    );
    const first = must(items.find((s) => s.key !== NONE));
    const url = `/api/portfolio/subcontractors/${encodeURIComponent(first.key)}`;
    const profile = SubcontractorProfileSchema.parse((await http().get(`${url}?logType=MS`).set(as('viewer'))).body);
    expect(profile.performance.ranking.sample).toBe(first.total);
    expect(profile.performance.rejection).toMatchObject({ rate: profile.tiles.reviseOrRejected.rate, target: 0.1 });

    const res = await http().get(`${url}/logs`).set(as('viewer'));
    expect(res.status).toBe(200);
    const { key, logs } = SubcontractorLogsSchema.parse(res.body);
    expect(key).toBe(first.key);
    expect(logs.map((l) => [l.logType, l.projectCount, l.tiles.total])).toEqual([
      ['SD', 0, 0],
      ['MS', 2, first.total],
      ['AB', 0, 0],
    ]);
    expect(logs[1]?.performance).toEqual(profile.performance);
    expect(logs[0]?.performance).toBeNull();
    expect((res.body as Record<string, unknown>).tiles).toBeUndefined();
  });

  it('refuses a log on the side-by-side answer, 404 for nobody, 401 without a session', async () => {
    const status = async (path: string) => (await http().get(`/api/portfolio/subcontractors/${path}`).set(as('viewer'))).status;
    expect(await status('nobody/logs')).toBe(404);
    expect(await status(`${encodeURIComponent(NONE)}/logs`)).toBe(404);
    expect(await status('nobody/logs?logType=SD')).toBe(400);
    expect(await status('nobody/logs?from=2026-10-02&to=2026-10-01')).toBe(400);
    expect((await http().get('/api/portfolio/subcontractors/nobody/logs')).status).toBe(401);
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
