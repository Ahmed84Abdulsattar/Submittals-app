import {
  CreatedUserSchema,
  MeSchema,
  ProjectListSchema,
  ProjectSchema,
  ReferenceListsSchema,
} from '@innovo/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ProjectRegistry } from '../../src/modules/projects';
import { refreshLogKpis } from '../../src/database';
import { createProject, createRow, createSourceFile } from '../db/factories';
import { asSystem } from '../db/system-actor';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { seedReference } from './reference-seed';
import { NEW_PASSWORD, adminClient, startTestApp, type TestApp, type TestClient } from './test-app';

const DOMAIN = 'innovogroup.com';

describe('projects (HTTP, PostgreSQL)', () => {
  let db: TestDatabase;
  let testApp: TestApp;
  let admin: TestClient;

  beforeAll(async () => {
    db = await startTestDatabase();
    testApp = await startTestApp(db.url);
  });
  afterAll(async () => {
    await testApp?.close();
    await db?.stop();
  });
  beforeEach(async () => {
    await db.reset();
    admin = await adminClient(testApp, db.prisma);
  });

  async function member(role: string, projectIds: string[]): Promise<{ client: TestClient; id: string }> {
    const email = `${role.toLowerCase()}${Math.random().toString(36).slice(2, 8)}@${DOMAIN}`;
    const created = CreatedUserSchema.parse((await admin.post('/users', { email, name: 'M', role, projectIds })).body);
    const client = testApp.client();
    await client.login(email, created.temporaryPassword);
    await client.post('/auth/change-password', { currentPassword: created.temporaryPassword, newPassword: NEW_PASSWORD });
    return { client, id: created.user.id };
  }

  it('gives admins every project and members only the ACTIVE ones they belong to (PENDING is admins only)', async () => {
    const active = await createProject(db.prisma, { status: 'ACTIVE' });
    const other = await createProject(db.prisma, { status: 'ACTIVE' });
    const pending = await createProject(db.prisma, { status: 'PENDING' });
    const { client } = await member('ENGINEER', [active.id, pending.id]);

    const mine = ProjectListSchema.parse((await client.get('/projects')).body);
    expect(mine.items.map((p) => p.id)).toEqual([active.id]);
    expect(MeSchema.parse((await client.get('/me')).body).projectIds).toEqual([active.id]);
    expect((await client.get(`/projects/${active.id}`)).status).toBe(200);
    for (const id of [other.id, pending.id, 'not-a-uuid'])
      expect((await client.get(`/projects/${id}`)).body).toMatchObject({ code: 'NOT_FOUND' });

    const all = ProjectListSchema.parse((await admin.get('/projects')).body);
    expect(all.items.map((p) => p.id).sort()).toEqual([active.id, other.id, pending.id].sort());
    const portfolio = ProjectListSchema.parse((await admin.get('/portfolio/projects')).body);
    expect(portfolio.items.map((p) => p.status)).toEqual(['ACTIVE', 'ACTIVE']);
    expect((await admin.get(`/projects/${pending.id}`)).status).toBe(200);
  });

  it('summarises counts of latest rows and the approval rate, and the sync state', async () => {
    const templateVersionId = await seedReference(db.prisma);
    const project = await createProject(db.prisma, { status: 'ACTIVE', templateVersionId });
    const file = await createSourceFile(db.prisma, project.id, 'SD');
    const base = { projectId: project.id, sourceFileId: file.id, logType: 'SD' as const };
    await createRow(db.prisma, base, { ref: 'SD-1', status: 'A', dateSubmitted: '2026-09-01', dateReturned: '2026-09-10' });
    await createRow(db.prisma, base, { ref: 'SD-2', rev: 1, status: 'B', dateSubmitted: '2026-09-01', dateReturned: '2026-09-10' });
    await createRow(db.prisma, base, { ref: 'SD-3', status: 'UR', dateSubmitted: '2026-09-01', overdueDays: 4 });
    await createRow(db.prisma, base, { ref: 'SD-4', status: 'C', dateSubmitted: '2026-09-01', dateReturned: '2026-09-12' });
    await createRow(db.prisma, base, { ref: 'SD-5', status: 'NS' });
    await createRow(db.prisma, base, { ref: 'SD-2', rev: 0, revisionState: 'S', status: 'C', dateSubmitted: '2026-08-01' });
    await refreshLogKpis(db.prisma, base);

    const abFile = await createSourceFile(db.prisma, project.id, 'AB');
    const ab = { projectId: project.id, sourceFileId: abFile.id, logType: 'AB' as const };
    await createRow(db.prisma, ab, { ref: 'SD-1', status: 'C', dateSubmitted: '2026-09-01', dateReturned: '2026-09-10' });
    await refreshLogKpis(db.prisma, ab);

    const [summary] = ProjectListSchema.parse((await admin.get('/portfolio/projects')).body).items;
    expect(summary).toMatchObject({
      logType: 'SD', logTypes: ['SD', 'AB'],
      total: 5, approved: 2, underReview: 1, reviseOrRejected: 1, overdue: 1,
      approvalRate: 0.4, syncStatus: 'NEVER_SYNCED',
    });
    // D40: one log's figures at a time, never SD + AB together.
    const [asBuilt] = ProjectListSchema.parse((await admin.get('/portfolio/projects?logType=AB')).body).items;
    expect(asBuilt).toMatchObject({ logType: 'AB', total: 1, approved: 0, reviseOrRejected: 1, approvalRate: 0 });
    const [material] = ProjectListSchema.parse((await admin.get('/projects?logType=MS')).body).items;
    expect(material).toMatchObject({ logType: 'MS', total: 0, approvalRate: null });
    expect((await admin.get('/projects?logType=SD,AB')).status).toBe(400);

    await db.prisma.syncRun.create({
      data: { fileId: file.id, projectId: project.id, logType: 'SD', trigger: 'MANUAL', status: 'SUCCEEDED_WITH_WARNINGS' },
    });
    const next = ProjectListSchema.parse((await admin.get('/projects')).body).items[0];
    expect(next?.syncStatus).toBe('WARNINGS');
  });

  it('returns the project with review days, rejection target, files, members and status codes', async () => {
    await seedReference(db.prisma);
    const project = await createProject(db.prisma, { reviewDaysRev0: 21, rejectionTarget: 0.15, client: 'Acme' });
    await createSourceFile(db.prisma, project.id, 'SD');
    const reply = await admin.get(`/projects/${project.id}`);
    const body = ProjectSchema.parse(reply.body);
    expect(body).toMatchObject({ reviewDaysRev0: 21, reviewDaysResubmission: 14, client: 'Acme', status: 'ACTIVE' });
    expect(body.settings.rejectionTarget).toBe(0.15);
    expect(body.settings.statusCodes.map((s) => s.code)).toEqual(['A', 'B', 'C', 'D', 'E', 'TR', 'UR', 'NS']);
    expect(body.sourceFiles.SD).toMatchObject({ logType: 'SD', status: 'ACTIVE' });
    expect(body.sourceFiles.MS).toBeNull();
  });

  it('approves a pending project with its members once, validating the users', async () => {
    const pending = await createProject(db.prisma, { status: 'PENDING' });
    const { client, id } = await member('ENGINEER', []);
    expect((await client.get(`/projects/${pending.id}`)).status).toBe(404);
    expect((await client.post(`/projects/${pending.id}/approve`, { userIds: [] })).body).toMatchObject({ code: 'FORBIDDEN' });

    const bad = await admin.post(`/projects/${pending.id}/approve`, { userIds: ['00000000-0000-4000-8000-000000000000'] });
    expect(bad.body).toMatchObject({ code: 'VALIDATION_FAILED', errors: [{ path: 'userIds' }] });
    const approved = ProjectSchema.parse((await admin.post(`/projects/${pending.id}/approve`, { userIds: [id] })).body);
    expect(approved).toMatchObject({ status: 'ACTIVE', memberIds: [id] });
    expect((await client.get(`/projects/${pending.id}`)).status).toBe(200);
    expect((await admin.post(`/projects/${pending.id}/approve`, { userIds: [] })).body).toMatchObject({ code: 'CONFLICT' });
    const row = await db.prisma.project.findUniqueOrThrow({ where: { id: pending.id } });
    expect(row.approvedAt).not.toBeNull();
    expect(await db.prisma.auditLog.count({ where: { action: 'project.approved' } })).toBe(1);
  });

  it('replaces the members, and removed members lose access at once', async () => {
    const project = await createProject(db.prisma, { status: 'ACTIVE' });
    const a = await member('ENGINEER', [project.id]);
    const b = await member('VIEWER', []);
    expect((await a.client.get(`/projects/${project.id}`)).status).toBe(200);
    const replaced = ProjectSchema.parse((await admin.put(`/projects/${project.id}/members`, { userIds: [b.id] })).body);
    expect(replaced.memberIds).toEqual([b.id]);
    expect((await a.client.get(`/projects/${project.id}`)).status).toBe(404);
    expect((await b.client.get(`/projects/${project.id}`)).status).toBe(200);
    expect((await a.client.put(`/projects/${project.id}/members`, { userIds: [] })).status).toBe(403);
  });

  it('serves the reference lists from the template defaults', async () => {
    await seedReference(db.prisma);
    const project = await createProject(db.prisma);
    await db.prisma.locationValue.createMany({
      data: [
        { projectId: project.id, line: 1, value: 'Phase 1', seq: 0 },
        { projectId: project.id, line: 2, value: 'B2', seq: 0 },
        { projectId: project.id, line: 1, value: 'Phase 2', seq: 1 },
      ],
    });
    const lists = ReferenceListsSchema.parse((await admin.get(`/projects/${project.id}/reference-lists`)).body);
    expect(lists.disciplines.map((d) => [d.code, d.name, d.variants, d.fallback])).toEqual([['STU', 'Structural', ['STR'], false], ['OT', 'Others', [], true]]);
    expect(lists.categories).toEqual([
      { name: '1.04 Concrete Works', group: '1. Structure', groupCode: 'S', defaultDiscipline: 'STU' },
    ]);
    expect(lists.materialItems).toEqual([{ name: 'Cement', category: '1.04 Concrete Works' }]);
    expect(lists.locations).toEqual({ location1: ['Phase 1', 'Phase 2'], location2: ['B2'], location3: [] });
    expect(lists.statusCodes).toHaveLength(8);
  });
});

describe('project creation (HTTP, PostgreSQL)', () => {
  let db: TestDatabase;
  let testApp: TestApp;
  let admin: TestClient;

  beforeAll(async () => {
    db = await startTestDatabase();
    testApp = await startTestApp(db.url);
  });
  afterAll(async () => {
    await testApp?.close();
    await db?.stop();
  });
  beforeEach(async () => {
    await db.reset();
    admin = await adminClient(testApp, db.prisma);
  });

  it('trims quote marks from the name on create (a quoted code is refused by the contract)', async () => {
    const reply = await admin.post('/projects', { code: 'i121', name: '"Marina"' });
    expect(ProjectSchema.parse(reply.body)).toMatchObject({ code: 'i121', name: 'Marina' });
    expect((await admin.post('/projects', { code: '"i122"', name: 'x' })).body).toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('lets an admin create an ACTIVE project with defaults, audits it and refuses everyone else', async () => {
    const reply = await admin.post('/projects', { code: ' Manual-01 ', name: 'Manual' });
    expect(reply.status).toBe(201);
    const project = ProjectSchema.parse(reply.body);
    expect(project).toMatchObject({ code: 'Manual-01', status: 'ACTIVE', reviewDaysRev0: 14, reviewDaysResubmission: 14, memberIds: [] });
    expect(project).toMatchObject({ settings: { rejectionTarget: 0.1, excelAgeWarningDays: 7 }, excelAge: { SD: null, MS: null, AB: null } });
    const audit = await db.prisma.auditLog.findFirstOrThrow({ where: { action: 'project.created' } });
    expect(audit).toMatchObject({ projectId: project.id, entityId: project.id });
    expect((await admin.get('/projects')).body).toMatchObject({ items: [{ id: project.id }] });

    const eng = await db.prisma.user.count();
    expect(eng).toBe(1);
    const created = CreatedUserSchema.parse((await admin.post('/users', { email: `e@${DOMAIN}`, name: 'E', role: 'TECHNICAL_MANAGER' })).body);
    const tm = testApp.client();
    await tm.login(`e@${DOMAIN}`, created.temporaryPassword);
    await tm.post('/auth/change-password', { currentPassword: created.temporaryPassword, newPassword: NEW_PASSWORD });
    expect((await tm.post('/projects', { code: 'Other', name: 'O' })).body).toMatchObject({ code: 'FORBIDDEN' });
  });

  it('takes explicit settings, refuses a duplicate in any case (409) and invalid input (400)', async () => {
    const ok = await admin.post('/projects', { code: 'Manual-02', name: 'S', reviewDaysRev0: 21, reviewDaysResubmission: 7, rejectionTarget: 0.2 });
    expect(ProjectSchema.parse(ok.body)).toMatchObject({ reviewDaysRev0: 21, reviewDaysResubmission: 7 });
    const dup = await admin.post('/projects', { code: 'MANUAL-02', name: 'Again' });
    expect(dup.status).toBe(409);
    expect(dup.body).toMatchObject({ code: 'PROJECT_CODE_TAKEN' });
    for (const bad of [{ code: '', name: 'x' }, { code: 'has space', name: 'x' }, { code: 'ixxx', name: 'x' }, { code: 'ok', name: '' }])
      expect((await admin.post('/projects', bad)).body).toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('is the project a later unified file with the same code (other case) is registered into', async () => {
    const created = ProjectSchema.parse((await admin.post('/projects', { code: 'i300', name: 'By hand' })).body);
    const registry = asSystem(testApp.app.get(ProjectRegistry));
    expect(await registry.findByCode('I300')).toMatchObject({ id: created.id, status: 'ACTIVE' });
    const again = await registry.registerFromFile({ code: ' I300 ', header: null, lists: null, templateVersion: null, fromSharePoint: false });
    expect(again.id).toBe(created.id);
    expect(again.status).toBe('ACTIVE');
    expect(await db.prisma.project.count()).toBe(1);
  });
});
