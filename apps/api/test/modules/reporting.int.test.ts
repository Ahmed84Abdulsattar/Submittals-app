import { MonthEndSnapshotSchema, MonthReportSchema } from '@innovo/contracts';
import { Module, type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CommonModule, PROJECT_ACCESS, SESSION_STORE, type ProjectAccess } from '../../src/common';
import { PrismaAuditTrail, PrismaService, PrismaUnitOfWork, TransactionRunner } from '../../src/database';
import { CLOCK } from '../../src/platform/clock';
import { APP_CONFIG } from '../../src/platform/config';
import { JOB_QUEUE, JOB_REGISTRY } from '../../src/platform/jobs';
import { AUDIT_TRAIL, UNIT_OF_WORK } from '../../src/platform/persistence';
import { ExportAudit } from '../../src/modules/submittals';
import { InMemoryJobQueue, JobCatalog } from '../../src/platform/jobs/testing';
import { CloseBaseline } from '../../src/modules/reporting/application/close-baseline';
import { CloseMonth, ClosePortfolioMonth, RecloseMonth } from '../../src/modules/reporting/application/close-month';
import { CloseMonthJob } from '../../src/modules/reporting/application/jobs';
import { closeMonthHandler } from '../../src/modules/reporting/application/jobs.registration';
import { ExportSnapshot } from '../../src/modules/reporting/application/export-snapshot';
import { ExportMonthReport } from '../../src/modules/reporting/application/export-month-report';
import { MonthDocuments } from '../../src/modules/reporting/application/month-documents';
import { MonthReportPdf } from '../../src/modules/reporting/application/month-report-pdf';
import { BrandedMonthReportPdf } from '../../src/modules/reporting/infrastructure/pdf/month-report-pdf';
import { GetPortfolioSnapshot } from '../../src/modules/reporting/application/get-portfolio-snapshot';
import { ListMonths } from '../../src/modules/reporting/application/list-months';
import { MonthCloser } from '../../src/modules/reporting/application/month-closer';
import { GetMonthReport, SaveMonthReport } from '../../src/modules/reporting/application/month-report';
import { MonthReportFreezer } from '../../src/modules/reporting/application/month-report-freezer';
import { BUSINESS_DAY, IMPORT_STATE, MONTH_REPORT_STORE, REPORT_ISSUES, type MonthReportStore } from '../../src/modules/reporting/application/month-report.ports';
import {
  PROJECT_DIRECTORY,
  SNAPSHOT_STORE,
  SOURCE_FILE_DIRECTORY,
  SUBMITTAL_READER,
  USER_DIRECTORY,
} from '../../src/modules/reporting/application/ports';
import { GetSnapshot, ListSnapshotRows, ListSnapshotVersions } from '../../src/modules/reporting/application/read-snapshots';
import { createWorld, projectOf } from '../../src/modules/reporting/application/reporting.fixture';
import { ExportsController } from '../../src/modules/reporting/http/exports.controller';
import { MonthReportsController } from '../../src/modules/reporting/http/month-reports.controller';
import { PortfolioSnapshotsController } from '../../src/modules/reporting/http/portfolio-snapshots.controller';
import { SnapshotsController } from '../../src/modules/reporting/http/snapshots.controller';
import { PrismaMonthReportStore } from '../../src/modules/reporting/infrastructure/prisma-month-report.store';
import { PrismaSnapshotStore } from '../../src/modules/reporting/infrastructure/prisma-snapshot.store';
import { createProject } from '../db/factories';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { bootModule } from '../support/boot-app';
import { oldCodeSnapshot } from './old-code-snapshot';
import { USERS, as, options, sessions } from './reporting-harness';
import { DOMAIN_PROBLEM_TABLES } from '../../src/domain-problems';

describe('reporting against real PostgreSQL', () => {
  let db: TestDatabase;
  let app: INestApplication;
  let projectIds: string[] = [];
  const world = createWorld();
  // M4: the portfolio close queues `reporting.close-month` jobs; the test runs them as the worker would.
  const jobs = new InMemoryJobQueue(new JobCatalog());
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    db = await startTestDatabase();
    const access: ProjectAccess = {
      statusOf: (id) => Promise.resolve(projectIds.includes(id) ? 'ACTIVE' : null),
      isMember: () => Promise.resolve(true),
      visibleProjectIds: () => Promise.resolve(projectIds),
    };

    @Module({
      providers: [
        { provide: SESSION_STORE, useValue: sessions },
        { provide: PROJECT_ACCESS, useValue: access },
      ],
      exports: [SESSION_STORE, PROJECT_ACCESS],
    })
    class PortsModule {}

    @Module({
      imports: [CommonModule.forRoot(options, [PortsModule], DOMAIN_PROBLEM_TABLES)],
      controllers: [SnapshotsController, MonthReportsController, PortfolioSnapshotsController, ExportsController],
      providers: [
        { provide: PrismaService, useValue: { base: db.prisma, client: db.prisma } },
        TransactionRunner,
        { provide: SNAPSHOT_STORE, useClass: PrismaSnapshotStore },
        { provide: PROJECT_DIRECTORY, useValue: world.ports.directory },
        { provide: SUBMITTAL_READER, useValue: world.ports.reader },
        { provide: SOURCE_FILE_DIRECTORY, useValue: world.ports.files },
        { provide: USER_DIRECTORY, useValue: world.ports.users },
        { provide: CLOCK, useValue: world.clock },
        // The real app loads the config globally; the exports need only the business time zone.
        { provide: APP_CONFIG, useValue: { businessTimeZone: 'UTC' } },
        { provide: JOB_QUEUE, useValue: jobs },
        { provide: JOB_REGISTRY, useValue: jobs },
        // The close-month handler, as ReportingJobsRegistration registers it in the app.
        {
          provide: CloseMonthJob.name,
          inject: [MonthCloser],
          useFactory: (closer: MonthCloser) => {
            jobs.handle(CloseMonthJob, closeMonthHandler(closer));
            return CloseMonthJob;
          },
        },
        { provide: MONTH_REPORT_STORE, useClass: PrismaMonthReportStore },
        { provide: UNIT_OF_WORK, useClass: PrismaUnitOfWork },
        { provide: AUDIT_TRAIL, useClass: PrismaAuditTrail },
        ExportAudit,
        { provide: BUSINESS_DAY, useValue: { of: (instant: string) => instant.slice(0, 10) } },
        { provide: REPORT_ISSUES, useValue: { ofProject: () => Promise.resolve([]) } },
        { provide: IMPORT_STATE, useValue: { rowsToReview: () => Promise.resolve(0) } },
        MonthReportFreezer,
        GetMonthReport,
        SaveMonthReport,
        MonthCloser,
        ListMonths,
        GetSnapshot,
        ListSnapshotVersions,
        ListSnapshotRows,
        CloseBaseline,
        CloseMonth,
        RecloseMonth,
        ClosePortfolioMonth,
        GetPortfolioSnapshot,
        MonthDocuments,
        ExportMonthReport,
        ExportSnapshot,
        { provide: MonthReportPdf, useClass: BrandedMonthReportPdf },
      ],
    })
    class TestAppModule {}

    app = await bootModule(TestAppModule, options);
  }, 180_000);
  afterAll(async () => {
    await app.close();
    await db.stop();
  });
  beforeEach(async () => {
    await db.reset();
    world.projects.clear();
    world.store.all.length = 0;
    jobs.pending.length = 0;
    const p1 = await createProject(db.prisma);
    const p2 = await createProject(db.prisma);
    projectIds = [p1.id, p2.id];
    world.add(projectOf(p1.id, { code: p1.code }));
    world.add(projectOf(p2.id, { code: p2.code }));
  });

  describe('frozen month-end snapshots', () => {
    const month = '2026-09';

    it('stores a closed month in PostgreSQL and reads it back as frozen', async () => {
      const id = projectIds[0] ?? '';
      const closed = await http().post(`/api/projects/${id}/snapshots/${month}/close`).set(as('admin', true));
      expect(closed.status).toBe(201);
      const snap = await http().get(`/api/projects/${id}/snapshots/${month}?logType=MS`).set(as('viewer'));
      const parsed = MonthEndSnapshotSchema.parse(snap.body);
      expect(parsed).toMatchObject({ version: 1, reportDate: '2026-09-30', rejectionTarget: 0.1 });
      expect(parsed.closedBy?.id).toBe(USERS.get('ADMIN')?.id);
      expect(await db.prisma.monthSnapshot.count()).toBe(1);
      expect(await db.prisma.monthSnapshotRow.count()).toBe(40);

      const rows = await http().get(`/api/projects/${id}/snapshots/${month}/rows?logType=MS&page=2&pageSize=30`).set(as('viewer'));
      expect(rows.body).toMatchObject({ page: 2, pageSize: 30, total: 40, totalPages: 2 });
      expect((rows.body as { items: unknown[] }).items).toHaveLength(10);
    });

    it('is append-only in the database: closed months cannot be updated or deleted', async () => {
      const id = projectIds[0] ?? '';
      await http().post(`/api/projects/${id}/snapshots/${month}/close`).set(as('admin', true));
      await expect(db.prisma.monthSnapshot.updateMany({ data: { rejectionTarget: 0.5 } })).rejects.toThrow();
      await expect(db.prisma.monthSnapshotRow.deleteMany({})).rejects.toThrow();
    });

    it('freezes the written report with the month, keeps its versions and refuses to rewrite them', async () => {
      const id = projectIds[0] ?? '';
      const url = `/api/projects/${id}/month-reports/${month}`;
      const text = { technicalIssues: 'Brackets late.', actionsTaken: '', impactNotes: '' };
      expect((await http().get(url).set(as('viewer'))).status).toBe(404);
      expect((await http().put(url).set(as('engineer', true)).send({ text })).status).toBe(403);
      expect((await http().put(url).set(as('admin', true)).send({ text })).body).toMatchObject({ state: 'DRAFT', text });
      await http().post(`/api/projects/${id}/snapshots/${month}/close`).set(as('admin', true));
      const frozen = MonthReportSchema.parse((await http().get(url).set(as('viewer'))).body);
      expect(frozen).toMatchObject({ state: 'FROZEN', text, versions: [{ version: 1, trigger: 'CLOSE' }] });

      const next = { ...text, impactNotes: 'Five days.' };
      expect((await http().put(url).set(as('admin', true)).send({ text: next })).status).toBe(400);
      const reason = 'The impact note was missing.';
      const changed = await http().put(url).set(as('admin', true)).send({ text: next, reason });
      expect((changed.body as { versions: { version: number }[] }).versions.map((v) => v.version)).toEqual([2, 1]);
      await expect(db.prisma.monthReportVersion.updateMany({ data: { impactNotes: 'x' } })).rejects.toThrow();
      await expect(db.prisma.monthReportVersion.deleteMany({})).rejects.toThrow();
    });

    it('drafts are started once and no longer open when the report is frozen', async () => {
      const id = projectIds[0] ?? '';
      const store = app.get<MonthReportStore>(MONTH_REPORT_STORE);
      await store.saveText(id, month, { technicalIssues: 'Early note', actionsTaken: '', impactNotes: '' }, USERS.get('ADMIN')?.id ?? '');
      await store.startDraft(id, month, '2026-10-06');
      await store.startDraft(id, month, '2026-10-09');
      expect(await store.openDrafts()).toEqual([{ projectId: id, month, autoFreezeOn: '2026-10-06' }]);
      expect((await store.draft(id, month))?.text.technicalIssues).toBe('Early note');
      await http().post(`/api/projects/${id}/snapshots/${month}/close`).set(as('admin', true));
      expect(await store.openDrafts()).toEqual([]);
    });

    it('a month frozen by the system has no person; a person is required for every other close', async () => {
      const id = projectIds[0] ?? '';
      await app.get(MonthCloser).close(id, { month, trigger: 'AUTO', reason: null, closedById: null });
      expect(await db.prisma.monthSnapshot.findFirstOrThrow()).toMatchObject({ trigger: 'AUTO', closedBy: null, version: 1 });
      expect(await db.prisma.monthReportVersion.findFirstOrThrow()).toMatchObject({ trigger: 'AUTO', frozenBy: null });
      const other = projectIds[1] ?? '';
      await expect(app.get(MonthCloser).close(other, { month, trigger: 'CLOSE', reason: null, closedById: null })).rejects.toThrow();
      expect(await db.prisma.monthReportVersion.count()).toBe(1);
    });

    it('closes the old months together as a baseline; the database refuses one without a reason', async () => {
      const [id = '', other = ''] = projectIds;
      const request = http().post(`/api/projects/${id}/months/baseline`).set(as('admin', true));
      expect((await request.send({ upTo: month, reason: 'Before the app was used' })).status).toBe(201);
      expect(await db.prisma.monthReportVersion.count({ where: { trigger: 'BASELINE', month } })).toBe(1);
      const closedById = USERS.get('ADMIN')?.id ?? '';
      await expect(app.get(MonthCloser).close(other, { month, trigger: 'BASELINE', reason: null, closedById })).rejects.toThrow();
    });

    it('keeps every version: re-close adds version 2, version 1 stays readable', async () => {
      const id = projectIds[0] ?? '';
      await http().post(`/api/projects/${id}/snapshots/${month}/close`).set(as('admin', true));
      const reason = 'The consultant returned late replies.';
      const next = await http().post(`/api/projects/${id}/snapshots/${month}/reclose`).set(as('admin', true)).send({ reason });
      expect(next.status).toBe(201);
      const versions = await http().get(`/api/projects/${id}/snapshots/${month}/versions?logType=MS`).set(as('viewer'));
      const listed = (versions.body as { items: { version: number; trigger: string }[] }).items;
      expect(listed.map((v) => `${v.version} ${v.trigger}`)).toEqual(['1 CLOSE', '2 RECLOSE']);
      const v1 = await http().get(`/api/projects/${id}/snapshots/${month}?logType=MS&version=1`).set(as('viewer'));
      expect(MonthEndSnapshotSchema.parse(v1.body).reason).toBeNull();
      expect(await db.prisma.monthSnapshot.count()).toBe(2);
    });

    it('answers a concurrent second close with 409 and keeps one version', async () => {
      const id = projectIds[0] ?? '';
      const results = await Promise.all([
        http().post(`/api/projects/${id}/snapshots/${month}/close`).set(as('admin', true)),
        http().post(`/api/projects/${id}/snapshots/${month}/close`).set(as('admin', true)),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(await db.prisma.monthSnapshot.count()).toBe(1);
    });

    it('closes all projects and sums them in the portfolio snapshot', async () => {
      const done = await http().post(`/api/portfolio/snapshots/${month}/close`).set(as('admin', true));
      expect(done.status).toBe(202);
      expect((done.body as { queued: { projectId: string }[] }).queued.map((q) => q.projectId)).toEqual(projectIds);
      expect(await db.prisma.monthSnapshot.count()).toBe(0);
      expect(await jobs.drain()).toBe(2);
      expect(await db.prisma.monthSnapshot.count()).toBe(2);
      const sum = await http().get(`/api/portfolio/snapshots/${month}?logType=MS`).set(as('viewer'));
      expect((sum.body as { kpis: { tiles: { total: number } } }).kpis.tiles.total).toBe(80);
    });

    it('exports a closed month from the stored rows', async () => {
      const id = projectIds[0] ?? '';
      await http().post(`/api/projects/${id}/snapshots/${month}/close`).set(as('admin', true));
      const res = await http()
        .get(`/api/projects/${id}/snapshots/${month}/export.xlsx?logType=MS`)
        .set(as('viewer'))
        .buffer(true)
        .parse((r: request.Response, cb: (error: Error | null, body: Buffer) => void) => {
          const chunks: Buffer[] = [];
          r.on('data', (c: Buffer) => chunks.push(c));
          r.on('end', () => cb(null, Buffer.concat(chunks)));
        });
      expect(res.status).toBe(200);
      expect((res.body as Buffer).subarray(0, 2).toString()).toBe('PK');
    });

    it('shows a month frozen with old discipline codes as the current codes, without rewriting it (D48)', async () => {
      const id = projectIds[0] ?? '';
      await http().post(`/api/projects/${id}/snapshots/${month}/close`).set(as('admin', true));
      const old = await oldCodeSnapshot(db.prisma, id, '2026-08');
      const snap = MonthEndSnapshotSchema.parse(
        (await http().get(`/api/projects/${id}/snapshots/2026-08?logType=MS`).set(as('viewer'))).body,
      );
      const labels = snap.kpis.byDiscipline.map((b) => b.label);
      expect(labels).toContain('STU');
      expect(labels).not.toContain('STR');
      expect(labels).not.toContain('?');
      expect(snap.kpis.byDiscipline.find((b) => b.label === 'STU')?.key).toBe('str'); // keys and figures stay frozen
      const rows = await http().get(`/api/projects/${id}/snapshots/2026-08/rows?logType=MS&pageSize=200`).set(as('viewer'));
      const shown = new Set((rows.body as { items: { discipline: string | null }[] }).items.map((r) => r.discipline));
      expect([...shown].every((d) => d === null || !['STR', 'CIV', 'FAC', 'ID', 'VT', '?'].includes(d))).toBe(true);
      // The stored snapshot keeps its old codes.
      const stored = await db.prisma.monthSnapshot.findUniqueOrThrow({ where: { id: old } });
      expect(JSON.stringify(stored.kpis)).toContain('"label":"STR"');
      expect(await db.prisma.monthSnapshotRow.count({ where: { snapshotId: old, discipline: 'FAC' } })).toBeGreaterThan(0);
    });
  });

});
