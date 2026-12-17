import { CreatedUserSchema, ProjectAdminListSchema, ProjectListSchema, ProjectSchema } from '@innovo/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createProject, createSourceFile } from '../db/factories';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { NEW_PASSWORD, adminClient, startTestApp, type TestApp, type TestClient } from './test-app';

const DOMAIN = 'innovogroup.com';

describe('admin Projects page (HTTP, PostgreSQL, D34)', () => {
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

  it('lists every project for admins, archived and pending included, with member counts and no files yet', async () => {
    const active = await createProject(db.prisma, { status: 'ACTIVE' });
    const pending = await createProject(db.prisma, { status: 'PENDING' });
    const archived = await createProject(db.prisma, { status: 'ARCHIVED' });
    await member('ENGINEER', [active.id]);

    const list = ProjectAdminListSchema.parse((await admin.get('/admin/projects')).body);
    expect(list.items.map((p) => p.id).sort()).toEqual([active.id, pending.id, archived.id].sort());
    expect(list.items.find((p) => p.id === active.id)).toMatchObject({
      status: 'ACTIVE', memberCount: 1, submittals: { SD: 0, MS: 0, AB: 0 }, rowsToReview: 0, lastImportAt: null,
    });
    expect(list.items.find((p) => p.id === archived.id)).toMatchObject({ status: 'ARCHIVED', memberCount: 0 });
  });

  it("shows each log's file in use, from importing's read port (null when the log has no file)", async () => {
    const project = await createProject(db.prisma, { status: 'ACTIVE' });
    const file = await createSourceFile(db.prisma, project.id, 'SD');
    const finishedAt = new Date('2026-11-18T09:30:00Z');
    await db.prisma.syncRun.create({
      data: { fileId: file.id, projectId: project.id, logType: 'SD', trigger: 'MANUAL', status: 'SUCCEEDED', finishedAt },
    });
    const [row] = ProjectAdminListSchema.parse((await admin.get('/admin/projects')).body).items;
    expect(row?.files.SD).toMatchObject({ id: file.id, fileName: 'SD.xlsx', status: 'IN_USE' });
    expect(row?.files.MS).toBeNull();
    expect(row?.files.AB).toBeNull();
    expect(row).toMatchObject({ rowsToReview: 0, lastImportAt: finishedAt.toISOString() });
  });

  it('edits name (surrounding quotes trimmed), review days and target, audited once; a no-op is not audited', async () => {
    const project = await createProject(db.prisma, { status: 'ACTIVE' });
    const reply = await admin.patch(`/projects/${project.id}`, {
      name: ' "Marina Tower" ', reviewDaysRev0: 21, reviewDaysResubmission: 7, rejectionTarget: 0.2, excelAgeWarningDays: 14,
    });
    expect(reply.status).toBe(200);
    const body = ProjectSchema.parse(reply.body);
    expect(body).toMatchObject({ name: 'Marina Tower', reviewDaysRev0: 21, reviewDaysResubmission: 7 });
    expect(body.settings.rejectionTarget).toBe(0.2);
    expect(body.settings.excelAgeWarningDays).toBe(14);
    expect((await admin.patch(`/projects/${project.id}`, { excelAgeWarningDays: 0 })).body).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(await db.prisma.auditLog.count({ where: { action: 'project.updated', entityId: project.id } })).toBe(1);

    expect((await admin.patch(`/projects/${project.id}`, { name: 'Marina Tower' })).status).toBe(200);
    expect(await db.prisma.auditLog.count({ where: { action: 'project.updated' } })).toBe(1);
    expect((await admin.patch(`/projects/${project.id}`, {})).body).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect((await admin.patch('/projects/00000000-0000-4000-8000-000000000000', { name: 'x' })).body)
      .toMatchObject({ code: 'NOT_FOUND' });
  });

  it('archiving hides the project from the portfolio and from members; unarchiving brings it back', async () => {
    const project = await createProject(db.prisma, { status: 'ACTIVE' });
    const { client } = await member('ENGINEER', [project.id]);

    const archived = ProjectSchema.parse((await admin.patch(`/projects/${project.id}`, { status: 'ARCHIVED' })).body);
    expect(archived.status).toBe('ARCHIVED');
    expect(ProjectListSchema.parse((await admin.get('/portfolio/projects')).body).items).toEqual([]);
    expect(ProjectListSchema.parse((await client.get('/projects')).body).items).toEqual([]);
    expect((await client.get(`/projects/${project.id}`)).status).toBe(404);
    expect(await db.prisma.auditLog.count({ where: { action: 'project.archived' } })).toBe(1);

    await admin.patch(`/projects/${project.id}`, { status: 'ACTIVE' });
    expect(ProjectListSchema.parse((await admin.get('/portfolio/projects')).body).items.map((p) => p.id)).toEqual([project.id]);
    expect((await client.get(`/projects/${project.id}`)).status).toBe(200);
    expect(await db.prisma.auditLog.count({ where: { action: 'project.unarchived' } })).toBe(1);
  });

  it('refuses a status change from or to PENDING (409 CONFLICT): pending projects go through /approve', async () => {
    const pending = await createProject(db.prisma, { status: 'PENDING' });
    const reply = await admin.patch(`/projects/${pending.id}`, { status: 'ACTIVE' });
    expect(reply.status).toBe(409);
    expect(reply.body).toMatchObject({ code: 'CONFLICT' });
    expect((await admin.patch(`/projects/${pending.id}`, { status: 'PENDING' })).body).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect((await db.prisma.project.findUniqueOrThrow({ where: { id: pending.id } })).status).toBe('PENDING');
  });

  it('refuses non-admins (403) on the list and on edit', async () => {
    const project = await createProject(db.prisma, { status: 'ACTIVE' });
    const { client } = await member('TECHNICAL_MANAGER', [project.id]);
    expect((await client.get('/admin/projects')).status).toBe(403);
    const edit = await client.patch(`/projects/${project.id}`, { name: 'Mine' });
    expect(edit.status).toBe(403);
    expect(edit.body).toMatchObject({ code: 'FORBIDDEN' });
    expect((await db.prisma.project.findUniqueOrThrow({ where: { id: project.id } })).name).not.toBe('Mine');
  });
});
