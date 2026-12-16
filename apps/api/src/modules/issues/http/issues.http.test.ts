import { IssueSchema, type ProblemDetails } from '@innovo/contracts';
import { Module, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
import { ListIssueCategories } from '../application/issue-categories';
import { CreateIssue, ListIssues, UpdateIssue } from '../application/issue-use-cases';
import { IssueSubmittals } from '../application/issue-submittals';
import { MemoryIssueAudit, MemoryIssueLinks, MemoryIssues, MemorySubmittals, directUnitOfWork } from '../application/issues.fakes.fixture';
import { SubmittalLookup } from '../../submittals';
import { ISSUE_AUDIT_TRAIL, ISSUE_LINK_STORE, ISSUE_REPOSITORY, ISSUE_UNIT_OF_WORK } from '../application/ports';
import { IssuesController } from './issues.controller';

const options: CommonOptions = {
  nodeEnv: 'test',
  cookieSecure: true,
  sessionIdleMinutes: 30,
  csrfSecret: 'q'.repeat(32),
  allowedOrigins: [],
  docsEnabled: false,
  logLevel: 'silent',
};
const ROLES = { engineer: 'ENGINEER', viewer: 'VIEWER' } as const;
const userOf = (role: SessionUser['role']): SessionUser => ({
  id: `u-${role}`,
  email: `${role}@innovogroup.com`,
  name: role,
  role,
  status: 'ACTIVE',
  mustChangePassword: false,
});
const sessions: SessionStore = {
  findByTokenHash: (hash) => {
    for (const role of Object.values(ROLES))
      if (sha256(role) === hash)
        return Promise.resolve({ id: role, user: userOf(role), expiresAt: new Date(Date.now() + 600_000), createdAt: new Date(), lastSeenAt: new Date() });
    return Promise.resolve(null);
  },
  extend: () => Promise.resolve(),
};
// No project is reachable and nobody is a member: issues are company-wide (D46), the guard must not ask.
const access: ProjectAccess = {
  statusOf: () => Promise.resolve(null),
  isMember: () => Promise.resolve(false),
  visibleProjectIds: () => Promise.resolve([]),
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
  controllers: [IssuesController],
  providers: [
    { provide: ISSUE_REPOSITORY, useClass: MemoryIssues },
    { provide: ISSUE_AUDIT_TRAIL, useClass: MemoryIssueAudit },
    { provide: ISSUE_UNIT_OF_WORK, useValue: directUnitOfWork },
    { provide: ISSUE_LINK_STORE, useClass: MemoryIssueLinks },
    { provide: SubmittalLookup, useValue: new MemorySubmittals() },
    IssueSubmittals,
    ListIssues,
    ListIssueCategories,
    CreateIssue,
    UpdateIssue,
  ],
})
class TestAppModule {}

const as = (role: keyof typeof ROLES, write = false): Record<string, string> => {
  const token = ROLES[role];
  const csrf = new SessionCookies(options).csrfTokenFor(sha256(token));
  return { cookie: `${SESSION_COOKIE}=${token}; ${CSRF_COOKIE}=${csrf}`, ...(write ? { [CSRF_HEADER]: csrf } : {}) };
};

describe('issues HTTP', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = (await Test.createTestingModule({ imports: [TestAppModule] }).compile()).createNestApplication();
    configureApp(app, options, createLogger(options), '0.0.0-test');
    await app.init();
  });
  afterAll(async () => {
    await app.close();
  });

  it('creates (201), lists and updates an issue without any project; only issues:write may write', async () => {
    const body = { type: 'CONCERN', title: 'Crane clash', buildingCodes: ['B2'] };
    expect((await http().post('/api/issues').set(as('viewer', true)).send(body)).status).toBe(403);
    const created = await http().post('/api/issues').set(as('engineer', true)).send(body);
    expect(created.status).toBe(201);
    const issue = IssueSchema.parse(created.body);
    const page = await http().get('/api/issues?type=CONCERN').set(as('viewer'));
    expect(page.body).toMatchObject({ total: 1, page: 1, pageSize: 50 });
    expect(issue.status).toBe('OPEN');
    const patched = await http().patch(`/api/issues/${issue.id}`).set(as('engineer', true)).send({ status: 'CLOSED' });
    expect(IssueSchema.parse(patched.body)).toMatchObject({ status: 'CLOSED', title: 'Crane clash' });
    expect((await http().get('/api/projects/p1/issues').set(as('viewer'))).status).toBe(404);
  });

  it('counts the impact log per category for every reader; one sheet at a time (ADR-0023)', async () => {
    const add = (over: object) => http().post('/api/issues').set(as('engineer', true)).send({ type: 'IMPACT', title: 'Delay', ...over });
    await add({ category: 'Late approval' });
    await add({});
    const res = await http().get('/api/issues/by-category').set(as('viewer'));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      type: 'IMPACT',
      items: [
        { category: 'Late approval', open: 1, closed: 0, total: 1 },
        { category: null, open: 1, closed: 0, total: 1 },
      ],
    });
    expect((await http().get('/api/issues/by-category?type=IMPACT,CONCERN').set(as('viewer'))).status).toBe(400);
    expect((await http().get('/api/issues/by-category')).status).toBe(401);
  });

  it('answers 400 for a bad body (unknown field, empty patch, missing title) and 404 for an unknown issue', async () => {
    const post = (b: unknown) => http().post('/api/issues').set(as('engineer', true)).send(b as object);
    expect((await post({ type: 'CONCERN', status: 'OPEN' })).status).toBe(400);
    expect((await post({ type: 'CONCERN', title: 't', status: 'OPEN', hack: 1 })).status).toBe(400);
    expect((await post({ type: 'CONCERN', title: 't', status: 'Open' })).status).toBe(400);
    const patch = (id: string, b: object) => http().patch(`/api/issues/${id}`).set(as('engineer', true)).send(b);
    expect((await patch('i1', {})).status).toBe(400);
    expect((await patch('i1', { type: 'IMPACT' })).status).toBe(400);
    const missing = await patch('nope', { status: 'CLOSED' });
    expect(missing.status).toBe(404);
    expect((missing.body as ProblemDetails).code).toBe('NOT_FOUND');
  });

  it('answers 422 ISSUE_STATUS_TRANSITION_NOT_ALLOWED for a status change the rules refuse (D57)', async () => {
    const post = (b: object) => http().post('/api/issues').set(as('engineer', true)).send(b);
    const refusedCreate = await post({ type: 'CONCERN', title: 'Born closed', status: 'CLOSED' });
    expect(refusedCreate.status).toBe(422);
    const { id } = IssueSchema.parse((await post({ type: 'IMPACT', title: 'Delay' })).body);
    const refused = await http().patch(`/api/issues/${id}`).set(as('engineer', true)).send({ status: 'REOPENED' });
    expect(refused.status).toBe(422);
    expect(refused.body as ProblemDetails).toMatchObject({
      status: 422,
      code: 'ISSUE_STATUS_TRANSITION_NOT_ALLOWED',
      detail: 'An issue can only be closed when open or reopened, and reopened when closed.',
    });
  });
});
