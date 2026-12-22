import { LessonSchema, type Lesson } from '@innovo/contracts';
import { Module, type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, expect } from 'vitest';
import {
  CommonModule,
  PROJECT_ACCESS,
  SESSION_STORE,
  type CommonOptions,
  type ProjectAccess,
} from '../../src/common';
import { bootModule } from '../support/boot-app';
import { sessionStub } from '../support/session-stub';
import { PrismaAuditTrail, PrismaService, PrismaUnitOfWork, TransactionRunner } from '../../src/database';
import {
  DecideLesson,
  ProposeChange,
  SubmitLesson,
  WithdrawChange,
} from '../../src/modules/lessons/application/lesson-review-use-cases';
import {
  AddLesson,
  ChangeLesson,
  DeleteLesson,
  GetLesson,
  ListLessons,
} from '../../src/modules/lessons/application/lesson-use-cases';
import { LessonWriter } from '../../src/modules/lessons/application/lesson-writer';
import { LESSON_REPOSITORY } from '../../src/modules/lessons/application/ports';
import { AUDIT_TRAIL, UNIT_OF_WORK } from '../../src/platform/persistence';
import { LessonsController } from '../../src/modules/lessons/http/lessons.controller';
import { PrismaLessonRepository } from '../../src/modules/lessons/infrastructure/prisma-lesson.repository';
import { CLOCK, SystemClock } from '../../src/platform/clock';
import { createProject } from '../db/factories';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { DOMAIN_PROBLEM_TABLES } from '../../src/domain-problems';

const options: CommonOptions = {
  env: 'test',
  logLevel: 'silent',
  http: { allowedOrigins: [], docsEnabled: false },
  auth: { sessionSecret: 'l'.repeat(32), sessionIdleMinutes: 30, cookieSecure: true },
};
const ROLES = { admin: 'ADMIN', tm: 'TECHNICAL_MANAGER', engineer: 'ENGINEER', viewer: 'VIEWER' } as const;
const stub = sessionStub(ROLES, options);
export const USERS = stub.users;
const sessions = stub.sessions;
export const as = stub.as;
export type RoleKey = keyof typeof ROLES;

export interface ListBody {
  items: { title: string }[];
  total: number;
  totalPages: number;
}

export const url = '/api/lessons';
export const body = (over: object = {}) => ({
  title: 'Crane clash',
  date: '2026-10-01',
  description: 'Cranes overlapped.',
  recommendation: 'Plan lifts together.',
  ...over,
});

const USE_CASES = [
  LessonWriter, ListLessons, GetLesson, AddLesson, ChangeLesson, DeleteLesson, SubmitLesson, DecideLesson, ProposeChange,
  WithdrawChange,
];

/** The real controller, use cases and repository; sessions and project access are fixed. */
async function bootApp(db: TestDatabase, projectIds: () => string[]): Promise<INestApplication> {
  // The viewer is a member of no project: lessons are company-wide (D46), so it still reads them all.
  const access: ProjectAccess = {
    statusOf: (id) => Promise.resolve(projectIds().includes(id) ? 'ACTIVE' : null),
    isMember: (userId) => Promise.resolve(userId !== USERS.get('VIEWER')?.id),
    visibleProjectIds: (user) => Promise.resolve(user.role === 'VIEWER' ? [] : projectIds()),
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
    controllers: [LessonsController],
    providers: [
      { provide: PrismaService, useValue: { base: db.prisma, client: db.prisma } },
      TransactionRunner,
      { provide: CLOCK, useValue: new SystemClock('Asia/Dubai') },
      { provide: LESSON_REPOSITORY, useClass: PrismaLessonRepository },
      { provide: AUDIT_TRAIL, useClass: PrismaAuditTrail },
      { provide: UNIT_OF_WORK, useClass: PrismaUnitOfWork },
      ...USE_CASES,
    ],
  })
  class TestAppModule {}

  return bootModule(TestAppModule, options);
}

/** The requests the tests share: publish a lesson, read it as a role, and an admin's decision on it. */
function lessonCalls(http: () => ReturnType<typeof request>) {
  /** A lesson of `by`, submitted and approved: what everybody reads. */
  const publish = async (over: object = {}, by: RoleKey = 'engineer'): Promise<Lesson> => {
    const made = LessonSchema.parse((await http().post(url).set(as(by, true)).send(body(over))).body);
    await http().post(`${url}/${made.id}/submit`).set(as(by, true));
    const done = await review(made.id, { decision: 'approve' });
    expect(done.status).toBe(200);
    return LessonSchema.parse(done.body);
  };
  const read = async (id: string, role: RoleKey): Promise<Lesson> =>
    LessonSchema.parse((await http().get(`${url}/${id}`).set(as(role))).body);
  /** An admin decides on the lesson as it is now, or (with `expectedUpdatedAt` in the decision) as they read it before. */
  const review = async (id: string, decision: object) => {
    const { updatedAt } = (await http().get(`${url}/${id}`).set(as('admin'))).body as Partial<Lesson>;
    const expectedUpdatedAt = updatedAt ?? new Date(0).toISOString();
    return http().post(`${url}/${id}/review`).set(as('admin', true)).send({ expectedUpdatedAt, ...decision });
  };
  return { http, publish, read, review };
}

/** The lessons module on a real database, as an HTTP server; one user per role, and two projects, before every test. */
export function lessonsHarness() {
  let db: TestDatabase;
  let app: INestApplication;
  let ids: string[] = [];
  beforeAll(async () => {
    db = await startTestDatabase();
    app = await bootApp(db, () => ids);
  }, 180_000);
  afterAll(async () => {
    await app.close();
    await db.stop();
  });
  beforeEach(async () => {
    await db.reset();
    for (const u of USERS.values())
      await db.prisma.user.create({
        data: { id: u.id, email: u.email, name: u.name, role: u.role, passwordHash: 'x' },
      });
    ids = [(await createProject(db.prisma)).id, (await createProject(db.prisma)).id];
  });

  return { ...lessonCalls(() => request(app.getHttpServer())), database: () => db.prisma, projectIds: () => ids };
}
