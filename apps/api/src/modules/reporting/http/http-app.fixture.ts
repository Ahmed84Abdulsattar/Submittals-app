import { Module, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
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
} from '../../../common';
import { CloseBaseline } from '../application/close-baseline';
import { ClosePortfolioMonth, CloseMonth, RecloseMonth } from '../application/close-month';
import { ExportMonthReport } from '../application/export-month-report';
import { ExportSnapshot } from '../application/export-snapshot';
import { GetPortfolioKpis, GetProjectKpis } from '../application/get-kpis';
import { GetProjectPackages } from '../application/get-packages';
import { GetPortfolioSnapshot } from '../application/get-portfolio-snapshot';
import { ListMonths } from '../application/list-months';
import { GetMonthReport, SaveMonthReport } from '../application/month-report';
import { ListMonthsAwaitingClose } from '../application/months-awaiting-close';
import { GetSnapshot, ListSnapshotRows, ListSnapshotVersions } from '../application/read-snapshots';
import type { World } from '../application/reporting.fixture';
import { GetSubcontractorDirectory, GetSubcontractorLogs, GetSubcontractorProfile } from '../application/subcontractors';
import { ExportsController } from './exports.controller';
import { KpisController } from './kpis.controller';
import { MonthReportsController } from './month-reports.controller';
import { MonthsController } from './months.controller';
import { PackagesController } from './packages.controller';
import { PortfolioSnapshotsController } from './portfolio-snapshots.controller';
import { SnapshotsController } from './snapshots.controller';
import { SubcontractorsController } from './subcontractors.controller';
import { DOMAIN_PROBLEM_TABLES } from '../../../domain-problems';

/** The reporting controllers over an in-memory world (test only): sessions by role token, projects p1 and p2 visible. */

const options: CommonOptions = {
  env: 'test',
  logLevel: 'silent',
  http: { allowedOrigins: [], docsEnabled: false },
  auth: { sessionSecret: 'z'.repeat(32), sessionIdleMinutes: 30, cookieSecure: true },
};

const TOKENS = { admin: 'ADMIN', tm: 'TECHNICAL_MANAGER', engineer: 'ENGINEER', viewer: 'VIEWER' } as const;
export type Role = keyof typeof TOKENS;

const user = (role: SessionUser['role']): SessionUser => ({
  id: `u-${role}`,
  email: `${role}@innovogroup.com`,
  name: role,
  role,
  status: 'ACTIVE',
  mustChangePassword: false,
});

const sessions: SessionStore = {
  findByTokenHash: (hash) => {
    for (const role of Object.values(TOKENS))
      if (sha256(role) === hash)
        return Promise.resolve({ id: role, user: user(role), expiresAt: new Date(Date.now() + 600_000), createdAt: new Date(), lastSeenAt: new Date() });
    return Promise.resolve(null);
  },
  extend: () => Promise.resolve(),
};

const access: ProjectAccess = {
  statusOf: (id) => Promise.resolve(id === 'p1' || id === 'p2' ? 'ACTIVE' : null),
  isMember: () => Promise.resolve(true),
  visibleProjectIds: () => Promise.resolve(['p1', 'p2']),
};

/** Cookie (and, for writes, CSRF header) of a signed-in user of the role. */
export const as = (role: Role, write = false): Record<string, string> => {
  const token = TOKENS[role];
  const csrf = new SessionCookies(options).csrfTokenFor(sha256(token));
  return {
    cookie: `${SESSION_COOKIE}=${token}; ${CSRF_COOKIE}=${csrf}`,
    ...(write ? { [CSRF_HEADER]: csrf } : {}),
  };
};

function providersOf(world: World) {
  return [
    { provide: GetProjectKpis, useValue: world.kpis },
    { provide: GetPortfolioKpis, useValue: world.portfolioKpis },
    { provide: GetProjectPackages, useValue: world.packages },
    { provide: ListMonths, useValue: world.months },
    { provide: ListMonthsAwaitingClose, useValue: world.awaitingClose },
    { provide: GetMonthReport, useValue: world.report },
    { provide: SaveMonthReport, useValue: world.saveReport },
    { provide: GetSnapshot, useValue: world.snapshot },
    { provide: ListSnapshotVersions, useValue: world.versions },
    { provide: ListSnapshotRows, useValue: world.rowsPage },
    { provide: CloseMonth, useValue: world.close },
    { provide: CloseBaseline, useValue: world.baseline },
    { provide: RecloseMonth, useValue: world.reclose },
    { provide: ClosePortfolioMonth, useValue: world.closeAll },
    { provide: GetPortfolioSnapshot, useValue: world.portfolioSnapshot },
    { provide: ExportSnapshot, useValue: world.exporter },
    { provide: ExportMonthReport, useValue: world.reportExporter },
    { provide: GetSubcontractorDirectory, useValue: world.subcontractors },
    { provide: GetSubcontractorProfile, useValue: world.subcontractor },
    { provide: GetSubcontractorLogs, useValue: world.subcontractorLogs },
  ];
}

/** Boots the reporting controllers with the use cases of `world`, the shared HTTP setup (problems, guards, CSRF). */
export async function startReportingApp(world: World): Promise<INestApplication> {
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
    controllers: [
      KpisController,
      SnapshotsController,
      MonthsController,
      MonthReportsController,
      PortfolioSnapshotsController,
      ExportsController,
      SubcontractorsController,
      PackagesController,
    ],
    providers: providersOf(world),
  })
  class TestAppModule {}

  const ref = await Test.createTestingModule({ imports: [TestAppModule] }).compile();
  const app = ref.createNestApplication();
  configureApp(app, options, createLogger(options), '0.0.0-test');
  await app.init();
  return app;
}
