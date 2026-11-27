import { randomUUID } from 'node:crypto';
import { LessonSchema, type ProblemDetails } from '@innovo/contracts';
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
import { PrismaService, TransactionRunner } from '../../src/database';
import {
  AddLesson,
  ChangeLesson,
  DeleteLesson,
  GetLesson,
  ListLessons,
} from '../../src/modules/lessons/application/lesson-use-cases';
import { LESSON_AUDIT, LESSON_REPOSITORY, LESSON_UNIT_OF_WORK } from '../../src/modules/lessons/application/ports';
import { LessonsController } from '../../src/modules/lessons/http/lessons.controller';
import { PrismaLessonAuditTrail, PrismaLessonUnitOfWork } from '../../src/modules/lessons/infrastructure/prisma-lesson-audit';
import { PrismaLessonRepository } from '../../src/modules/lessons/infrastructure/prisma-lesson.repository';
import { createProject } from '../db/factories';
import { startTestDatabase, type TestDatabase } from '../db/test-database';

const options: CommonOptions = {
  nodeEnv: 'test',
  cookieSecure: true,
  sessionIdleMinutes: 30,
  csrfSecret: 'l'.repeat(32),
  allowedOrigins: [],
  docsEnabled: false,
  logLevel: 'silent',
};
const ROLES = { admin: 'ADMIN', tm: 'TECHNICAL_MANAGER', viewer: 'VIEWER' } as const;
const USERS = new Map<string, SessionUser>(
  Object.values(ROLES).map((role) => [
    role,
    {
      id: randomUUID(),
      email: `${role.toLowerCase()}@innovogroup.com`,
      name: role,
      role,
      status: 'ACTIVE',
      mustChangePassword: false,
    },
  ]),
);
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

interface ListBody {
  items: { title: string }[];
  total: number;
  totalPages: number;
}

describe('lessons learned against real PostgreSQL', () => {
  let db: TestDatabase;
  let app: INestApplication;
  let ids: string[] = [];
  const url = '/api/lessons';
  const http = () => request(app.getHttpServer());
  const body = (over: object = {}) => ({
    title: 'Crane clash',
    date: '2026-10-01',
    description: 'Cranes overlapped.',
    recommendation: 'Plan lifts together.',
    ...over,
  });

  beforeAll(async () => {
    db = await startTestDatabase();
    // The viewer is a member of no project: lessons are company-wide (D46), so it still reads them all.
    const access: ProjectAccess = {
      statusOf: (id) => Promise.resolve(ids.includes(id) ? 'ACTIVE' : null),
      isMember: (userId) => Promise.resolve(userId !== USERS.get('VIEWER')?.id),
      visibleProjectIds: (user) => Promise.resolve(user.role === 'VIEWER' ? [] : ids),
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
      controllers: [LessonsController],
      providers: [
        { provide: PrismaService, useValue: { base: db.prisma, client: db.prisma } },
        TransactionRunner,
        { provide: LESSON_REPOSITORY, useClass: PrismaLessonRepository },
        { provide: LESSON_AUDIT, useClass: PrismaLessonAuditTrail },
        { provide: LESSON_UNIT_OF_WORK, useClass: PrismaLessonUnitOfWork },
        ListLessons,
        GetLesson,
        AddLesson,
        ChangeLesson,
        DeleteLesson,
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
    for (const u of USERS.values())
      await db.prisma.user.create({
        data: { id: u.id, email: u.email, name: u.name, role: u.role, passwordHash: 'x' },
      });
    ids = [(await createProject(db.prisma)).id, (await createProject(db.prisma)).id];
  });

  it('lets an admin add, read, change and delete; stored without a project, the author is the session user', async () => {
    const created = await http().post(url).set(as('admin', true)).send(body());
    expect(created.status).toBe(201);
    const lesson = LessonSchema.parse(created.body);
    expect(created.body).not.toHaveProperty('projectId');
    expect(lesson.author).toEqual({ id: USERS.get('ADMIN')?.id, name: 'ADMIN' });
    expect(lesson.date).toBe('2026-10-01');
    expect((await db.prisma.lesson.findUniqueOrThrow({ where: { id: lesson.id } })).projectId).toBeNull();
    expect(LessonSchema.parse((await http().get(`${url}/${lesson.id}`).set(as('viewer'))).body).id).toBe(lesson.id);
    const patched = await http()
      .patch(`${url}/${lesson.id}`)
      .set(as('admin', true))
      .send({ title: 'Renamed', date: '2026-10-05' });
    expect(LessonSchema.parse(patched.body)).toMatchObject({
      title: 'Renamed',
      date: '2026-10-05',
      description: 'Cranes overlapped.',
      author: { name: 'ADMIN' },
    });
    expect((await http().delete(`${url}/${lesson.id}`).set(as('admin', true))).status).toBe(204);
    expect((await http().get(`${url}/${lesson.id}`).set(as('admin'))).status).toBe(404);
    const audit = await db.prisma.auditLog.findMany({ where: { entityId: lesson.id }, orderBy: { createdAt: 'asc' } });
    expect(audit.map(({ action, entityType, projectId, actorId }) => ({ action, entityType, projectId, actorId }))).toEqual(
      ['lesson.created', 'lesson.updated', 'lesson.deleted'].map((action) => ({ action, entityType: 'lesson', projectId: null, actorId: USERS.get('ADMIN')?.id })),
    );
    expect(audit[1]).toMatchObject({ before: { title: 'Crane clash', date: '2026-10-01' }, after: { title: 'Renamed', date: '2026-10-05' } });
    expect(audit[2]?.before).toMatchObject({ title: 'Renamed', description: 'Cranes overlapped.' });
  });

  it('refuses everybody but an admin to write (403) and validates the body (400)', async () => {
    for (const role of ['tm', 'viewer'] as const) {
      expect((await http().post(url).set(as(role, true)).send(body())).status, role).toBe(403);
      expect((await http().delete(`${url}/${randomUUID()}`).set(as(role, true))).status, role).toBe(403);
    }
    expect((await http().post(url).set(as('admin', true)).send(body({ title: '' }))).status).toBe(400);
    expect((await http().post(url).set(as('admin', true)).send({ ...body(), author: 'x' })).status).toBe(400);
    expect((await http().post(url).set(as('admin', true)).send({ ...body(), projectId: ids[0] })).status).toBe(400);
    expect((await http().patch(`${url}/${randomUUID()}`).set(as('admin', true)).send({})).status).toBe(400);
  });

  it('is company-wide: a member of no project reads, changes keep the hidden link, old project routes are gone', async () => {
    const legacy = await db.prisma.lesson.create({
      data: { projectId: ids[1], title: 'Old project lesson', date: new Date('2026-09-01'), description: 'd', recommendation: 'r', authorId: USERS.get('ADMIN')?.id ?? '' },
    });
    const listed = (await http().get(url).set(as('viewer'))).body as ListBody;
    expect(listed.items.map((l) => l.title)).toEqual(['Old project lesson']);
    expect((await http().get(`${url}/${legacy.id}`).set(as('viewer'))).status).toBe(200);
    expect((await http().patch(`${url}/${legacy.id}`).set(as('admin', true)).send({ title: 'Renamed' })).status).toBe(200);
    expect((await db.prisma.lesson.findUniqueOrThrow({ where: { id: legacy.id } })).projectId).toBe(ids[1]);
    expect((await http().get(`/api/projects/${ids[0]}/lessons`).set(as('admin'))).status).toBe(404);
    expect((await http().post(`/api/projects/${ids[0]}/lessons`).set(as('admin', true)).send(body())).status).toBe(404);
    expect((await http().get(`${url}?projectIds=${ids[0]}`).set(as('admin'))).status).toBe(400);
    const res = await http().get(`${url}/not-a-uuid`).set(as('admin'));
    expect(res.status).toBe(404);
    expect((res.body as ProblemDetails).code).toBe('NOT_FOUND');
  });

  it('lists with search, date range, sort and paging over every lesson', async () => {
    const add = (over: object) => http().post(url).set(as('admin', true)).send(body(over));
    await add({ title: 'Concrete cracks', date: '2026-08-01', recommendation: 'Cure longer' });
    await add({ title: 'Crane clash', date: '2026-10-01' });
    const list = async (path: string, role: keyof typeof ROLES = 'admin') =>
      (await http().get(path).set(as(role))).body as ListBody;
    expect((await list(url)).items.map((l) => l.title)).toEqual(['Crane clash', 'Concrete cracks']);
    expect((await list(`${url}?sort=date`)).items.map((l) => l.title)).toEqual(['Concrete cracks', 'Crane clash']);
    expect((await list(`${url}?q=CURE`)).items.map((l) => l.title)).toEqual(['Concrete cracks']);
    expect((await list(`${url}?dateFrom=2026-09-01`)).items.map((l) => l.title)).toEqual(['Crane clash']);
    expect((await list(`${url}?dateTo=2026-08-31`)).total).toBe(1);
    expect(await list(`${url}?pageSize=1&page=2`)).toMatchObject({ total: 2, totalPages: 2 });
    expect((await http().get(`${url}?dateFrom=2026-10-01&dateTo=2026-01-01`).set(as('admin'))).status).toBe(400);
    expect((await list(url, 'viewer')).total).toBe(2);
  });
});
