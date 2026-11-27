import { randomUUID } from 'node:crypto';
import { MonthEndSnapshotSchema } from '@innovo/contracts';
import { Module, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  CSRF_COOKIE,
  CSRF_HEADER,
  CommonModule,
  PROJECT_ACCESS,
  SESSION_COOKIE,
  SESSION_STORE,
  SessionCookies,
  configureApp,
  createLogger,
  sha256,
  type CommonOptions,
  type ProjectAccess,
  type SessionStore,
  type SessionUser,
} from '../../src/common';
import { PrismaService, TransactionRunner, type Prisma } from '../../src/database';
import { CLOCK } from '../../src/platform/clock';
import { EVENT_BUS } from '../../src/platform/events';
import { CloseMonth, ClosePortfolioMonth, RecloseMonth } from '../../src/modules/reporting/application/close-month';
import { ExportSnapshot } from '../../src/modules/reporting/application/export-snapshot';
import { GetPortfolioSnapshot } from '../../src/modules/reporting/application/get-portfolio-snapshot';
import { ListMonths } from '../../src/modules/reporting/application/list-months';
import { MonthCloser } from '../../src/modules/reporting/application/month-closer';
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
import { PortfolioSnapshotsController } from '../../src/modules/reporting/http/portfolio-snapshots.controller';
import { SnapshotsController } from '../../src/modules/reporting/http/snapshots.controller';
import { PrismaSnapshotStore } from '../../src/modules/reporting/infrastructure/prisma-snapshot.store';
import { createProject } from '../db/factories';
import { startTestDatabase, type TestDatabase } from '../db/test-database';

const options: CommonOptions = {
  nodeEnv: 'test',
  cookieSecure: true,
  sessionIdleMinutes: 30,
  csrfSecret: 'k'.repeat(32),
  allowedOrigins: [],
  docsEnabled: false,
  logLevel: 'silent',
};
const ROLES = { admin: 'ADMIN', engineer: 'ENGINEER', viewer: 'VIEWER' } as const;
const userOf = (role: SessionUser['role']): SessionUser => ({
  id: randomUUID(),
  email: `${role}@innovogroup.com`,
  name: role,
  role,
  status: 'ACTIVE',
  mustChangePassword: false,
});
const USERS = new Map(Object.values(ROLES).map((role) => [role, userOf(role)]));

const sessions: SessionStore = {
  findByTokenHash: (hash) => {
    for (const [role, user] of USERS)
      if (sha256(role) === hash)
        return Promise.resolve({ id: role, user, expiresAt: new Date(Date.now() + 600_000), createdAt: new Date(), lastSeenAt: new Date() });
    return Promise.resolve(null);
  },
  extend: () => Promise.resolve(),
};

const as = (role: keyof typeof ROLES, write = false): Record<string, string> => {
  const token = ROLES[role];
  const csrf = new SessionCookies(options).csrfTokenFor(sha256(token));
  return { cookie: `${SESSION_COOKIE}=${token}; ${CSRF_COOKIE}=${csrf}`, ...(write ? { [CSRF_HEADER]: csrf } : {}) };
};

/** Old (pre-D48) code for a canonical one, as months closed before 23 Nov 2026 store them. */
const OLD_CODE: Record<string, string> = { STU: 'STR', CIVIL: 'CIV', BMU: 'FAC', INT: 'ID', VET: 'VT', OT: '?' };
const oldCode = (code: string): string => OLD_CODE[code] ?? code;
type Json = Prisma.InputJsonValue;

describe('reporting against real PostgreSQL', () => {
  let db: TestDatabase;
  let app: INestApplication;
  let projectIds: string[] = [];
  const world = createWorld();
  const http = () => request(app.getHttpServer());

  /** A copy of the closed month as another month, its discipline codes written the old way (inserts only: append-only). */
  async function oldCodeSnapshot(projectId: string, month: string): Promise<string> {
    const frozen = await db.prisma.monthSnapshot.findFirstOrThrow({ where: { projectId }, include: { rows: true } });
    const summary = frozen.kpis as { byDiscipline: { key: string; label: string }[] };
    const byDiscipline = summary.byDiscipline.map((b) => ({ ...b, key: oldCode(b.label).toLowerCase(), label: oldCode(b.label) }));
    const created = await db.prisma.monthSnapshot.create({
      data: {
        projectId, logType: frozen.logType, month, version: 1, trigger: 'CLOSE', closedBy: frozen.closedBy,
        reportDate: frozen.reportDate, rejectionTarget: frozen.rejectionTarget, reviewDaysRev0: frozen.reviewDaysRev0,
        reviewDaysResubmission: frozen.reviewDaysResubmission, kpis: { ...summary, byDiscipline } as Json,
        subcontractors: frozen.subcontractors as Json, monthlyProgress: frozen.monthlyProgress as Json,
      },
    });
    await db.prisma.monthSnapshotRow.createMany({
      data: frozen.rows.map((row) => {
        const code = row.discipline === null ? null : oldCode(row.discipline);
        const data = { ...(row.data as object), discipline: code } as Json;
        return { snapshotId: created.id, seq: row.seq, submittalRef: row.submittalRef, rev: row.rev, status: row.status, discipline: code, data };
      }),
    });
    return created.id;
  }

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
      imports: [CommonModule.forRoot(options, [PortsModule])],
      controllers: [SnapshotsController, PortfolioSnapshotsController, ExportsController],
      providers: [
        { provide: PrismaService, useValue: { base: db.prisma, client: db.prisma } },
        TransactionRunner,
        { provide: SNAPSHOT_STORE, useClass: PrismaSnapshotStore },
        { provide: PROJECT_DIRECTORY, useValue: world.ports.directory },
        { provide: SUBMITTAL_READER, useValue: world.ports.reader },
        { provide: SOURCE_FILE_DIRECTORY, useValue: world.ports.files },
        { provide: USER_DIRECTORY, useValue: world.ports.users },
        { provide: CLOCK, useValue: world.clock },
        { provide: EVENT_BUS, useValue: world.events },
        MonthCloser,
        ListMonths,
        GetSnapshot,
        ListSnapshotVersions,
        ListSnapshotRows,
        CloseMonth,
        RecloseMonth,
        ClosePortfolioMonth,
        GetPortfolioSnapshot,
        ExportSnapshot,
      ],
    })
    class TestAppModule {}

    app = (await Test.createTestingModule({ imports: [TestAppModule] }).compile()).createNestApplication();
    configureApp(app, options, createLogger(options), '0.0.0-test');
    await app.init();
  }, 180_000);
  afterAll(async () => {
    await app.close();
    await db.stop();
  });
  beforeEach(async () => {
    await db.reset();
    world.projects.clear();
    world.store.all.length = 0;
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
      expect(parsed.closedBy.id).toBe(USERS.get('ADMIN')?.id);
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

    it('keeps every version: re-close adds version 2, version 1 stays readable', async () => {
      const id = projectIds[0] ?? '';
      await http().post(`/api/projects/${id}/snapshots/${month}/close`).set(as('admin', true));
      const reason = 'The consultant returned late replies.';
      const next = await http().post(`/api/projects/${id}/snapshots/${month}/reclose`).set(as('admin', true)).send({ reason });
      expect(next.status).toBe(201);
      const versions = await http().get(`/api/projects/${id}/snapshots/${month}/versions?logType=MS`).set(as('viewer'));
      expect((versions.body as { items: { version: number; trigger: string }[] }).items.map((v) => [v.version, v.trigger])).toEqual([
        [1, 'CLOSE'],
        [2, 'RECLOSE'],
      ]);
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
      expect(done.status).toBe(201);
      expect((done.body as { items: unknown[] }).items).toHaveLength(2);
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
      const old = await oldCodeSnapshot(id, '2026-08');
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
