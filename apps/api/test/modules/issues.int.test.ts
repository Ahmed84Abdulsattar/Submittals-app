import { randomUUID } from 'node:crypto';
import { IssueSchema, type Issue, type ProblemDetails } from '@innovo/contracts';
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
import { ListIssueCategories } from '../../src/modules/issues/application/issue-categories';
import { CreateIssue, ListIssues, UpdateIssue } from '../../src/modules/issues/application/issue-use-cases';
import { IssueSubmittals } from '../../src/modules/issues/application/issue-submittals';
import { ISSUE_AUDIT_TRAIL, ISSUE_LINK_STORE, ISSUE_REPOSITORY, ISSUE_UNIT_OF_WORK } from '../../src/modules/issues/application/ports';
import { IssuesController } from '../../src/modules/issues/http/issues.controller';
import { PrismaIssueAuditTrail, PrismaIssueUnitOfWork } from '../../src/modules/issues/infrastructure/prisma-issue-audit';
import { PrismaIssueLinkStore } from '../../src/modules/issues/infrastructure/prisma-issue-link.store';
import { PrismaIssueRepository } from '../../src/modules/issues/infrastructure/prisma-issue.repository';
import { SubmittalLookup } from '../../src/modules/submittals';
import { PrismaSubmittalLookup } from '../../src/modules/submittals/infrastructure/prisma-submittal-lookup';
import { createProject, createRow, createSourceFile } from '../db/factories';
import { startTestDatabase, type TestDatabase } from '../db/test-database';

const options: CommonOptions = {
  nodeEnv: 'test',
  cookieSecure: true,
  sessionIdleMinutes: 30,
  csrfSecret: 'i'.repeat(32),
  allowedOrigins: [],
  docsEnabled: false,
  logLevel: 'silent',
};
const ROLES = { engineer: 'ENGINEER', viewer: 'VIEWER' } as const;
const USERS = new Map<string, SessionUser>(
  Object.values(ROLES).map((role) => [
    role,
    { id: randomUUID(), email: `${role.toLowerCase()}@innovogroup.com`, name: role, role, status: 'ACTIVE', mustChangePassword: false },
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
/** Nobody is a member of any project: issues are company-wide (D46), the guard must never ask. */
const access: ProjectAccess = {
  statusOf: () => Promise.resolve('ACTIVE'),
  isMember: () => Promise.resolve(false),
  visibleProjectIds: () => Promise.resolve([]),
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

describe('issues (company-wide, D46) against real PostgreSQL', () => {
  let db: TestDatabase;
  let app: INestApplication;
  const url = '/api/issues';
  const http = () => request(app.getHttpServer());
  const concern = (over: object = {}) => ({ type: 'CONCERN', title: 'Crane clash', ...over });

  beforeAll(async () => {
    db = await startTestDatabase();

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
      controllers: [IssuesController],
      providers: [
        { provide: PrismaService, useValue: { base: db.prisma, client: db.prisma } },
        TransactionRunner,
        { provide: ISSUE_REPOSITORY, useClass: PrismaIssueRepository },
        { provide: ISSUE_AUDIT_TRAIL, useClass: PrismaIssueAuditTrail },
        { provide: ISSUE_UNIT_OF_WORK, useClass: PrismaIssueUnitOfWork },
        { provide: ISSUE_LINK_STORE, useClass: PrismaIssueLinkStore },
        { provide: SubmittalLookup, useClass: PrismaSubmittalLookup },
        IssueSubmittals,
        ListIssues,
        ListIssueCategories,
        CreateIssue,
        UpdateIssue,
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
  });

  it('creates an issue without a project (201), lists and updates it; only issues:write may write', async () => {
    expect((await http().post(url).set(as('viewer', true)).send(concern())).status).toBe(403);
    const created = await http().post(url).set(as('engineer', true)).send(concern({ buildingCodes: ['B2'], targetDate: '2026-12-01' }));
    expect(created.status).toBe(201);
    const issue = IssueSchema.parse(created.body);
    expect(created.body).not.toHaveProperty('projectId');
    const stored = await db.prisma.issue.findUniqueOrThrow({ where: { id: issue.id } });
    expect(stored).toMatchObject({ projectId: null, createdBy: USERS.get('ENGINEER')?.id });
    const page = await http().get(`${url}?type=CONCERN`).set(as('viewer'));
    expect(page.body).toMatchObject({ total: 1, page: 1, pageSize: 50 });
    expect(stored.status).toBe('OPEN');
    const patched = await http().patch(`${url}/${issue.id}`).set(as('engineer', true)).send({ status: 'CLOSED' });
    expect(IssueSchema.parse(patched.body)).toMatchObject({ status: 'CLOSED', title: 'Crane clash', targetDate: '2026-12-01' });
    expect((await http().patch(`${url}/${issue.id}`).set(as('viewer', true)).send({ status: 'REOPENED' })).status).toBe(403);
  });

  it('shows every issue to every reader, old project-linked ones included; an update keeps the hidden link', async () => {
    const project = await createProject(db.prisma);
    const old = await db.prisma.issue.create({ data: { projectId: project.id, type: 'IMPACT', title: 'Old delay', status: 'OPEN', risk: 'High' } });
    await http().post(url).set(as('engineer', true)).send(concern());
    const all = (await http().get(url).set(as('viewer'))).body as ListBody;
    expect(all.items.map((i) => i.title)).toEqual(['Crane clash', 'Old delay']);
    const patched = await http().patch(`${url}/${old.id}`).set(as('engineer', true)).send({ status: 'CLOSED' });
    expect(patched.status).toBe(200);
    expect((await db.prisma.issue.findUniqueOrThrow({ where: { id: old.id } })).projectId).toBe(project.id);
    expect((await http().get(`/api/projects/${project.id}/issues`).set(as('viewer'))).status).toBe(404);
    expect((await http().post(url).set(as('engineer', true)).send(concern({ projectId: project.id }))).status).toBe(400);
  });

  it('names the submittals it affects by Ref.: every revision finds it, a new revision is the one to open (ADR-0017 A2)', async () => {
    const project = await createProject(db.prisma);
    const file = await createSourceFile(db.prisma, project.id, 'MS');
    const addRow = (rev: number) => createRow(db.prisma, { projectId: project.id, sourceFileId: file.id, logType: 'MS' }, { ref: 'MS-001', rev });
    const rev0 = await addRow(0);
    const link = { projectId: project.id, logType: 'MS', submittalRef: 'ms-001' };
    const { id } = IssueSchema.parse((await http().post(url).set(as('engineer', true)).send(concern({ submittals: [link] }))).body);
    await http().post(url).set(as('engineer', true)).send(concern({ title: 'Other' }));
    const rev1 = await addRow(1);
    for (const row of [rev0, rev1]) {
      const page = (await http().get(`${url}?submittalId=${row.id}`).set(as('viewer'))).body as { items: Issue[] };
      expect(page.items).toMatchObject([{ id, submittals: [{ ...link, submittalRef: 'MS-001', submittalId: rev1.id }] }]);
    }
    const patch = (body: object) => http().patch(`${url}/${id}`).set(as('engineer', true)).send(body);
    expect((await patch({ title: 'Renamed', submittals: [{ ...link, submittalRef: 'MS-999' }] })).status).toBe(400);
    expect(await db.prisma.issue.findUniqueOrThrow({ where: { id } })).toMatchObject({ title: 'Crane clash' });
    expect(IssueSchema.parse((await patch({ submittals: [] })).body).submittals).toEqual([]);
  });

  it('filters, searches, sorts and pages in the database', async () => {
    const add = (over: object) => http().post(url).set(as('engineer', true)).send(concern(over));
    await add({ title: 'Crane clash', buildingCodes: ['B1'], targetDate: '2026-12-10' });
    const steel = await add({ title: 'Late steel', buildingCodes: ['B2'], targetDate: '2026-11-30' });
    await http().patch(`${url}/${IssueSchema.parse(steel.body).id}`).set(as('engineer', true)).send({ status: 'CLOSED' });
    const impact = await add({ type: 'IMPACT', title: 'Rain delay', risk: 'High', issuedAt: '2026-10-01', targetDate: '2026-11-15', buildingCodes: ['B2'] });
    const list = async (query: string) => ((await http().get(`${url}${query}`).set(as('viewer'))).body as ListBody).items.map((i) => i.title);
    expect(await list('?type=IMPACT')).toEqual(['Rain delay']);
    expect(await list('?status=CLOSED')).toEqual(['Late steel']);
    expect(await list('?building=B1')).toEqual(['Crane clash']);
    expect(await list('?q=STEEL')).toEqual(['Late steel']);
    expect(await list('?status=OPEN&building=B2')).toEqual(['Rain delay']);
    expect((await http().get(`${url}?status=Closed`).set(as('viewer'))).status).toBe(400);
    expect(await list('?sort=targetDate')).toEqual(['Rain delay', 'Late steel', 'Crane clash']);
    expect((await list('?sort=-risk'))[0]).toBe('Rain delay'); // empty risks go last
    const paged = (await http().get(`${url}?pageSize=2&page=2`).set(as('viewer'))).body as ListBody;
    expect(paged).toMatchObject({ total: 3, totalPages: 2 });
    expect(paged.items).toHaveLength(1);
    const { id } = IssueSchema.parse(impact.body);
    const cleared = await http().patch(`${url}/${id}`).set(as('engineer', true)).send({ targetDate: null });
    expect(IssueSchema.parse(cleared.body)).toMatchObject({ targetDate: null, issuedAt: '2026-10-01', risk: 'High' });
  });

  it('counts the whole impact log per category, open and closed, whatever the spelling (ADR-0023)', async () => {
    const add = (over: object) => db.prisma.issue.create({ data: { type: 'IMPACT', title: 'Delay', ...over } });
    await add({ category: 'Late approval' });
    await add({ category: 'Late approval', status: 'CLOSED' });
    await add({ category: ' late  APPROVAL', status: 'REOPENED' });
    await add({ category: 'Design change', status: 'CLOSED' });
    await add({ category: null });
    await add({ category: '  ' });
    await add({ category: 'Late approval', type: 'CONCERN' });
    const res = await http().get(`${url}/by-category`).set(as('viewer'));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      type: 'IMPACT',
      items: [
        { category: 'Late approval', open: 2, closed: 1, total: 3 },
        { category: 'Design change', open: 0, closed: 1, total: 1 },
        { category: null, open: 2, closed: 0, total: 2 },
      ],
    });
    expect((await http().get(`${url}/by-category?type=CONCERN`).set(as('viewer'))).body).toMatchObject({ items: [{ total: 1 }] });
  });

  it('answers 400 for a bad body and 404 NOT_FOUND for an unknown or malformed issue id', async () => {
    const post = (b: object) => http().post(url).set(as('engineer', true)).send(b);
    expect((await post({ type: 'CONCERN', status: 'OPEN' })).status).toBe(400);
    expect((await post({ ...concern(), status: 'In progress' })).status).toBe(400);
    expect((await post({ ...concern(), hack: 1 })).status).toBe(400);
    const patch = (id: string, b: object) => http().patch(`${url}/${id}`).set(as('engineer', true)).send(b);
    expect((await patch(randomUUID(), {})).status).toBe(400);
    expect((await patch(randomUUID(), { type: 'IMPACT' })).status).toBe(400);
    for (const id of [randomUUID(), 'nope']) {
      const missing = await patch(id, { status: 'CLOSED' });
      expect(missing.status).toBe(404);
      expect((missing.body as ProblemDetails).code).toBe('NOT_FOUND');
    }
  });

  describe('status OPEN | CLOSED | REOPENED (D57)', () => {
    const patch = (id: string, body: object) => http().patch(`${url}/${id}`).set(as('engineer', true)).send(body);
    const create = async (over: object = {}) => IssueSchema.parse((await http().post(url).set(as('engineer', true)).send(concern(over))).body);
    const auditOf = (id: string) =>
      db.prisma.auditLog.findMany({ where: { entityType: 'issue', entityId: id }, orderBy: { createdAt: 'asc' } });

    it('closes, reopens and closes again; every real change is audited, the same status again is no change', async () => {
      const { id } = await create();
      expect((await patch(id, { status: 'CLOSED' })).body).toMatchObject({ status: 'CLOSED' });
      expect((await patch(id, { status: 'REOPENED', risk: 'High' })).body).toMatchObject({ status: 'REOPENED', risk: 'High' });
      expect((await patch(id, { status: 'REOPENED', title: 'Crane clash B2' })).body).toMatchObject({ status: 'REOPENED', title: 'Crane clash B2' });
      expect((await patch(id, { status: 'CLOSED' })).body).toMatchObject({ status: 'CLOSED' });
      const actorId = USERS.get('ENGINEER')?.id;
      expect((await auditOf(id)).map(({ action, actorId: by, projectId, before, after }) => ({ action, by, projectId, before, after }))).toEqual([
        { action: 'issue.closed', by: actorId, projectId: null, before: { status: 'OPEN' }, after: { status: 'CLOSED' } },
        { action: 'issue.reopened', by: actorId, projectId: null, before: { status: 'CLOSED' }, after: { status: 'REOPENED' } },
        { action: 'issue.closed', by: actorId, projectId: null, before: { status: 'REOPENED' }, after: { status: 'CLOSED' } },
      ]);
    });

    it('refuses any other change and a non-OPEN start with 422, leaving the issue and the audit untouched', async () => {
      const { id } = await create();
      const refuse = async (body: object) => {
        const res = await patch(id, body);
        expect(res.status).toBe(422);
        expect(res.body as ProblemDetails).toMatchObject({
          code: 'ISSUE_STATUS_TRANSITION_NOT_ALLOWED',
          detail: 'An issue can only be closed when open or reopened, and reopened when closed.',
        });
      };
      await refuse({ status: 'REOPENED', title: 'changed' });
      await patch(id, { status: 'CLOSED' });
      await refuse({ status: 'OPEN' });
      expect(await db.prisma.issue.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'CLOSED', title: 'Crane clash' });
      expect(await auditOf(id)).toHaveLength(1);
      expect((await http().post(url).set(as('engineer', true)).send(concern({ status: 'CLOSED' }))).status).toBe(422);
      expect(await db.prisma.issue.count()).toBe(1);
    });

    it('lets only one of two simultaneous closes through', async () => {
      const { id } = await create();
      const answers = await Promise.all([patch(id, { status: 'CLOSED' }), patch(id, { status: 'CLOSED' })]);
      // Overlapping: the second is refused (422). One after the other: closing a closed issue is no change (200).
      expect([[200, 200], [200, 422]]).toContainEqual(answers.map((a) => a.status).sort());
      expect(await auditOf(id)).toHaveLength(1);
    });

    it('filters by several statuses and sorts by status in the order OPEN, CLOSED, REOPENED', async () => {
      const open = await create({ title: 'A open' });
      const closed = await create({ title: 'B closed' });
      const reopened = await create({ title: 'C reopened' });
      await patch(closed.id, { status: 'CLOSED' });
      await patch(reopened.id, { status: 'CLOSED' });
      await patch(reopened.id, { status: 'REOPENED' });
      const titles = async (query: string) => ((await http().get(`${url}${query}`).set(as('viewer'))).body as ListBody).items.map((i) => i.title);
      expect(await titles('?status=OPEN,REOPENED')).toEqual([open.title, reopened.title]);
      expect(await titles('?sort=status')).toEqual(['A open', 'B closed', 'C reopened']);
      expect(await titles('?sort=-status')).toEqual(['C reopened', 'B closed', 'A open']);
    });
  });
});

