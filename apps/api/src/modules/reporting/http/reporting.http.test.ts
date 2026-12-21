import {
  KpiSummarySchema,
  MonthAwaitingCloseListSchema,
  MonthEndSnapshotSchema,
  PortfolioCloseQueuedSchema,
  PortfolioSnapshotSchema,
  type ProblemDetails,
} from '@innovo/contracts';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import msExpected from '../../../../../../docs/data/fixtures/ms-sample-expected.json';
import { createWorld, projectOf } from '../application/reporting.fixture';
import { as, startReportingApp } from './http-app.fixture';

const world = createWorld();
world.add(projectOf('p1'));
world.add(projectOf('p2'));

describe('reporting HTTP', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await startReportingApp(world);
  });
  afterAll(async () => {
    await app.close();
  });

  describe('KPIs', () => {
    it('answers the project KPIs with the fixture numbers, validated by the contract', async () => {
      const res = await http().get('/api/projects/p1/kpis?logType=MS').set(as('viewer'));
      expect(res.status).toBe(200);
      const kpis = KpiSummarySchema.parse(res.body);
      expect(kpis.scope.filters).toEqual({ logType: 'MS' });
      expect(kpis.tiles.total).toBe(msExpected.kpis.total);
      expect(kpis.tiles.approved.count).toBe(msExpected.kpis.approved);
      expect(kpis.approvalRate).toBeCloseTo(msExpected.kpis.approvalRate, 6);
    });

    it('applies the filters of the query string and rejects bad ones with 400', async () => {
      const ok = await http().get('/api/projects/p1/kpis?logType=SD').set(as('viewer'));
      expect((ok.body as { tiles: { total: number } }).tiles.total).toBe(0);
      const byDefault = KpiSummarySchema.parse((await http().get('/api/projects/p1/kpis').set(as('viewer'))).body);
      expect(byDefault.scope.filters).toEqual({ logType: 'SD' });
      expect(byDefault.tiles.total).toBe(0);
      for (const query of ['logType=XX', 'logType=SD,MS', 'logType=SD&logType=MS', 'logType=MS&location1=Podium']) {
        const bad = await http().get(`/api/projects/p1/kpis?${query}`).set(as('viewer'));
        expect(bad.status, query).toBe(400);
        expect((bad.body as ProblemDetails).code).toBe('VALIDATION_FAILED');
      }
    });

    it('answers the portfolio KPIs for the projects the caller sees', async () => {
      const res = await http().get('/api/portfolio/kpis?logType=MS').set(as('viewer'));
      expect(res.status).toBe(200);
      const kpis = KpiSummarySchema.parse(res.body);
      expect(kpis.scope.projectIds).toEqual(['p1', 'p2']);
      expect(kpis.tiles.total).toBe(2 * msExpected.kpis.total);
      expect(kpis.byProject).toHaveLength(2);
    });

    it('needs a session and a project the caller can reach', async () => {
      expect((await http().get('/api/projects/p1/kpis')).status).toBe(401);
      expect((await http().get('/api/projects/nope/kpis').set(as('viewer'))).status).toBe(404);
    });
  });

  describe('month-end snapshots', () => {
    const month = '2026-09';

    it('lists month states: current month LIVE, ended months NOT_CLOSED', async () => {
      const res = await http().get('/api/projects/p1/months?logType=MS').set(as('viewer'));
      const items = (res.body as { items: { month: string; state: string }[] }).items;
      expect(items.find((m) => m.month === '2026-10')?.state).toBe('LIVE');
      expect(items.find((m) => m.month === month)?.state).toBe('NOT_CLOSED');
      const ab = await http().get('/api/projects/p1/months?logType=AB').set(as('viewer'));
      expect((ab.body as { items: { month: string }[] }).items.map((m) => m.month)).toEqual(['2026-10']);
      expect((await http().get('/api/projects/p1/months?logType=SD&logType=MS').set(as('viewer'))).status).toBe(400);
    });

    it('lists the ended months awaiting close for admins only (D62: in the app, no e-mail)', async () => {
      const res = await http().get('/api/months/awaiting-close').set(as('admin'));
      expect(res.status).toBe(200);
      const { items } = MonthAwaitingCloseListSchema.parse(res.body);
      expect(items.filter((i) => i.month === month).map((i) => i.project.code)).toEqual(['P1', 'P2']);
      expect(items.find((i) => i.month === month)?.logTypes).toContain('MS');
      expect((await http().get('/api/months/awaiting-close').set(as('viewer'))).status).toBe(403);
    });

    it('reads a month that is not closed as 404 NOT_FOUND', async () => {
      const res = await http().get(`/api/projects/p1/snapshots/${month}?logType=MS`).set(as('viewer'));
      expect(res.status).toBe(404);
      expect((res.body as ProblemDetails).code).toBe('NOT_FOUND');
    });

    it('lets only an admin close, and refuses a month that has not ended with 409', async () => {
      for (const role of ['tm', 'engineer', 'viewer'] as const) {
        expect((await http().post(`/api/projects/p1/snapshots/${month}/close`).set(as(role, true))).status).toBe(403);
      }
      expect((await http().post('/api/portfolio/snapshots/2026-09/close').set(as('tm', true))).status).toBe(403);
      const early = await http().post('/api/projects/p1/snapshots/2026-10/close').set(as('admin', true));
      expect(early.status).toBe(409);
      expect((early.body as ProblemDetails).code).toBe('CONFLICT');
      expect((await http().post('/api/projects/p1/snapshots/2026-9/close').set(as('admin', true))).status).toBe(400);
    });

    it('closes old months together for an admin with a reason (A5)', async () => {
      const url = '/api/projects/p1/months/baseline';
      const body = { upTo: '2026-07', reason: 'Months from before the app' };
      expect((await http().post(url).set(as('tm', true)).send(body)).status).toBe(403);
      expect((await http().post(url).set(as('admin', true)).send({ upTo: '2026-07' })).status).toBe(400);
      const done = await http().post(url).set(as('admin', true)).send(body);
      expect(done.status).toBe(201);
      expect((done.body as { months: string[] }).months.at(-1)).toBe('2026-07');
    });

    it('closes a month: 201, frozen, readable, with versions, rows and exports', async () => {
      const closed = await http().post(`/api/projects/p1/snapshots/${month}/close`).set(as('admin', true));
      expect(closed.status).toBe(201);
      const [first] = (closed.body as { items: unknown[] }).items;
      expect(MonthEndSnapshotSchema.parse(first)).toMatchObject({ logType: 'MS', version: 1, trigger: 'CLOSE' });

      const snap = await http().get(`/api/projects/p1/snapshots/${month}?logType=MS`).set(as('viewer'));
      expect(MonthEndSnapshotSchema.parse(snap.body).reportDate).toBe('2026-09-30');
      expect((await http().post(`/api/projects/p1/snapshots/${month}/close`).set(as('admin', true))).status).toBe(409);

      const rows = await http().get(`/api/projects/p1/snapshots/${month}/rows?logType=MS&page=1&pageSize=10`).set(as('viewer'));
      expect(rows.body).toMatchObject({ page: 1, pageSize: 10, total: 40, totalPages: 4 });
      const versions = await http().get(`/api/projects/p1/snapshots/${month}/versions?logType=MS`).set(as('viewer'));
      expect((versions.body as { items: { version: number }[] }).items.map((v) => v.version)).toEqual([1]);

      expect((await http().get(`/api/projects/p1/snapshots/${month}/export.xlsx`).set(as('viewer'))).status).toBe(404);
      const xlsx = await http().get(`/api/projects/p1/snapshots/${month}/export.xlsx?logType=MS`).set(as('viewer')).buffer(true).parse(binary);
      expect(xlsx.status).toBe(200);
      expect(xlsx.headers['content-disposition']).toBe('attachment; filename="P1-2026-09.xlsx"');
      expect((xlsx.body as Buffer).subarray(0, 2).toString()).toBe('PK');
      const pdf = await http().get(`/api/projects/p1/snapshots/${month}/export.pdf?logType=MS`).set(as('viewer')).buffer(true).parse(binary);
      expect(pdf.headers['content-type']).toContain('application/pdf');
      expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    });

    it('re-closes with a reason: validation, admin only, version 2 keeps version 1', async () => {
      const url = `/api/projects/p1/snapshots/${month}/reclose`;
      const reason = 'The consultant returned late replies.';
      expect((await http().post(url).set(as('admin', true)).send({ reason: 'short' })).status).toBe(400);
      expect((await http().post(url).set(as('tm', true)).send({ reason })).status).toBe(403);
      const next = await http().post(url).set(as('admin', true)).send({ reason });
      expect(next.status).toBe(201);
      expect((next.body as { items: { version: number; reason: string }[] }).items[0]).toMatchObject({ version: 2, reason });
      const versions = await http().get(`/api/projects/p1/snapshots/${month}/versions?logType=MS`).set(as('viewer'));
      expect((versions.body as { items: { version: number }[] }).items.map((v) => v.version)).toEqual([1, 2]);
    });

    it('has no update or delete routes for closed months (405)', async () => {
      for (const method of ['put', 'patch', 'delete'] as const) {
        const res = await http()[method](`/api/projects/p1/snapshots/${month}`).set(as('admin', true)).send({});
        expect(res.status, method).toBe(405);
        expect((res.body as ProblemDetails).code).toBe('METHOD_NOT_ALLOWED');
      }
    });

    it('closes the month for every project and reads the portfolio snapshot', async () => {
      // M4: 202 with what was queued; the worker's jobs close the months.
      const done = await http().post(`/api/portfolio/snapshots/${month}/close`).set(as('admin', true));
      expect(done.status).toBe(202);
      expect(PortfolioCloseQueuedSchema.parse(done.body)).toEqual({ month, queued: [{ projectId: 'p2', code: 'P2' }] });
      expect(await world.jobs.drain()).toBe(1);
      const sum = await http().get(`/api/portfolio/snapshots/${month}?logType=MS`).set(as('viewer'));
      const parsed = PortfolioSnapshotSchema.parse(sum.body);
      expect(parsed.logType).toBe('MS');
      expect(parsed.projectIds).toEqual(['p1', 'p2']);
      expect(parsed.missingProjectIds).toEqual([]);
      expect(parsed.kpis.tiles.total).toBe(2 * msExpected.kpis.total);
      const sd = await http().get(`/api/portfolio/snapshots/${month}`).set(as('viewer'));
      expect(sd.status).toBe(404);
      expect((sd.body as ProblemDetails).code).toBe('NOT_FOUND');
    });
  });
});

function binary(res: request.Response, callback: (error: Error | null, body: Buffer) => void): void {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(c));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
}
