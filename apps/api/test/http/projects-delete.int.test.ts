import { CreatedUserSchema, ProjectDeletePreviewSchema } from '@innovo/contracts';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaClient } from '../../src/database';
import { STORAGE_PORT, type StoragePort } from '../../src/modules/files';
import { createProject, createRow, createSourceFile } from '../db/factories';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { NEW_PASSWORD, adminClient, startTestApp, type TestApp, type TestClient } from './test-app';

const DOMAIN = 'innovogroup.com';

/** A project with something in every table that belongs to it: two files, 3 rows, app data, 2 snapshot versions. */
async function seedFullProject(prisma: PrismaClient, actorId: string): Promise<{ id: string; code: string }> {
  const project = await createProject(prisma, { status: 'ACTIVE' });
  const projectId = project.id;
  const sd = await createSourceFile(prisma, projectId, 'SD');
  // As RegisterUpload stores it: the source reference, whose bytes are at log-uploads/<key> behind the StoragePort.
  await prisma.sourceFile.update({ where: { id: sd.id }, data: { storageKey: `upload:${project.id}` } });
  await createSourceFile(prisma, projectId, 'MS');
  const run = await prisma.syncRun.create({
    data: { fileId: sd.id, projectId, logType: 'SD', trigger: 'UPLOAD', status: 'SUCCEEDED' },
  });
  await prisma.syncHold.create({ data: { syncRunId: run.id, code: 'MANY_ROWS_REMOVED', message: 'held' } });
  await prisma.rowWarning.create({
    data: { syncRunId: run.id, fileId: sd.id, projectId, logType: 'SD', rowNumber: 9, code: 'W', message: 'w' },
  });
  await prisma.skippedRow.create({ data: { syncRunId: run.id, fileId: sd.id, rowNumber: 8, reason: 'NO_REF' } });
  await prisma.reviewRow.create({
    data: { fileId: sd.id, syncRunId: run.id, projectId, logType: 'SD', rowNumber: 7, ref: 'SD-9', payload: {}, payloadHash: 'h' },
  });
  const base = { projectId, sourceFileId: sd.id, logType: 'SD' as const };
  const row = await createRow(prisma, base, { ref: 'SD-1', status: 'A' });
  await createRow(prisma, base, { ref: 'SD-2' });
  await createRow(prisma, base, { ref: 'SD-3' });
  const submittal = { projectId, submittalId: row.id };
  await prisma.correction.create({ data: { ...submittal, field: 'title', reason: 'typo', createdBy: actorId } });
  await prisma.comment.create({ data: { ...submittal, authorId: actorId, body: 'note' } });
  await prisma.attachment.create({
    data: { ...submittal, fileName: 'a.pdf', contentType: 'application/pdf', sizeBytes: 10, storageKey: `attachments/${project.code}-a.pdf`, uploadedBy: actorId },
  });
  await prisma.issue.create({ data: { projectId, type: 'CONCERN', title: 'Late steel', status: 'OPEN' } });
  await prisma.lesson.create({
    data: { projectId, title: 'L', date: new Date('2026-10-01'), description: 'd', recommendation: 'r', authorId: actorId },
  });
  await prisma.locationValue.create({ data: { projectId, line: 1, value: 'Phase 1' } });
  await prisma.mappingProfile.create({
    data: { code: `legacy-custom-${project.code}-SD`, kind: 'LEGACY', name: 'legacy', logType: 'SD', projectCode: project.code },
  });
  await seedSnapshots(prisma, projectId, actorId);
  await prisma.auditLog.create({ data: { projectId, actorId, action: 'project.updated', entityType: 'project', entityId: projectId } });
  return project;
}

async function seedSnapshots(prisma: PrismaClient, projectId: string, closedBy: string): Promise<void> {
  const common = {
    projectId, logType: 'SD' as const, month: '2026-10', closedBy, reportDate: new Date('2026-10-31'),
    rejectionTarget: 0.1, reviewDaysRev0: 14, reviewDaysResubmission: 7, kpis: {}, monthlyProgress: [],
  };
  const first = await prisma.monthSnapshot.create({ data: { ...common, version: 1, trigger: 'CLOSE' } });
  await prisma.monthSnapshot.create({ data: { ...common, version: 2, trigger: 'RECLOSE', reason: 'late return' } });
  await prisma.monthSnapshotRow.create({ data: { snapshotId: first.id, seq: 1, submittalRef: 'SD-1', rev: 0, data: {} } });
}

describe('admin project delete (HTTP, PostgreSQL)', () => {
  let db: TestDatabase;
  let testApp: TestApp;
  let admin: TestClient;
  let adminId: string;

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
    adminId = (await db.prisma.user.findFirstOrThrow({ where: { email: `admin@${DOMAIN}` } })).id;
  });

  async function member(role: string, projectIds: string[]): Promise<TestClient> {
    const email = `${role.toLowerCase()}${Math.random().toString(36).slice(2, 8)}@${DOMAIN}`;
    const created = CreatedUserSchema.parse((await admin.post('/users', { email, name: 'M', role, projectIds })).body);
    const client = testApp.client();
    await client.login(email, created.temporaryPassword);
    await client.post('/auth/change-password', { currentPassword: created.temporaryPassword, newPassword: NEW_PASSWORD });
    return client;
  }

  it('previews what the delete removes', async () => {
    const project = await seedFullProject(db.prisma, adminId);
    await member('ENGINEER', [project.id]);
    const reply = await admin.get(`/projects/${project.id}/delete/preview`);
    expect(reply.status).toBe(200);
    expect(ProjectDeletePreviewSchema.parse(reply.body)).toEqual({
      files: 2, submittals: 3, comments: 1, corrections: 1, attachments: 1, reviewRows: 1,
      members: 1, monthSnapshots: 2,
    });
    expect((await admin.get('/projects/00000000-0000-4000-8000-000000000000/delete/preview')).status).toBe(404);
  });

  it('deletes the project and everything of it in one go; keeps other projects, the audit log, issues and lessons', async () => {
    const project = await seedFullProject(db.prisma, adminId);
    const other = await seedFullProject(db.prisma, adminId);
    await member('ENGINEER', [project.id, other.id]);
    const storage = testApp.app.get<StoragePort>(STORAGE_PORT, { strict: false });
    const keyOf = new Map([project, other].map((x) => [x.code, x.id]));
    const keys = (code: string) => [`log-uploads/${keyOf.get(code) ?? ''}`, `attachments/${code}-a.pdf`];
    for (const key of [...keys(project.code), ...keys(other.code)]) await storage.put(key, new Uint8Array([1]), 'application/octet-stream');

    const reply = await admin.delete(`/projects/${project.id}`);
    expect(reply.status).toBe(204);

    const p = db.prisma;
    const where = { projectId: project.id };
    const left = await Promise.all([
      p.project.count({ where: { id: project.id } }), p.sourceFile.count({ where }), p.syncRun.count({ where }),
      p.rowWarning.count({ where }), p.reviewRow.count({ where }), p.submittalRow.count({ where }),
      p.correction.count({ where }), p.comment.count({ where }), p.attachment.count({ where }), p.issue.count({ where }),
      p.lesson.count({ where }), p.projectMember.count({ where }), p.locationValue.count({ where }),
      p.monthSnapshot.count({ where }), p.mappingProfile.count({ where: { projectCode: project.code } }),
    ]);
    expect(left.every((n) => n === 0)).toBe(true);
    // Issues and lessons are company-wide (D46): kept, only their hidden project link is cleared (FK SET NULL).
    expect(await p.issue.count({ where: { projectId: null, title: 'Late steel' } })).toBe(1);
    expect(await p.lesson.count({ where: { projectId: null } })).toBe(1);
    expect(await p.issue.count({ where: { projectId: other.id } })).toBe(1);
    expect(await p.syncHold.count()).toBe(1);
    expect(await p.monthSnapshotRow.count()).toBe(1);
    expect(await p.submittalRow.count({ where: { projectId: other.id } })).toBe(3);
    expect(await p.projectMember.count({ where: { projectId: other.id } })).toBe(1);

    const audit = await p.auditLog.findMany({ where, orderBy: { createdAt: 'asc' } });
    expect(audit.map((a) => a.action)).toEqual(['project.updated', 'project.deleted']);
    expect(audit[1]).toMatchObject({ actorId: adminId, entityType: 'project', entityId: project.id });
    expect(audit[1]?.after).toMatchObject({ code: project.code, counts: { submittals: 3, monthSnapshots: 2, members: 1 } });

    for (const key of keys(project.code)) expect(await storage.exists(key)).toBe(false);
    for (const key of keys(other.code)) {
      expect(await storage.exists(key)).toBe(true);
      await storage.delete(key);
    }

    expect((await admin.get(`/projects/${project.id}`)).status).toBe(404);
    expect((await admin.delete(`/projects/${project.id}`)).status).toBe(404);
  });

  it('refuses non-admins (403) on preview and delete', async () => {
    const project = await createProject(db.prisma, { status: 'ACTIVE' });
    const manager = await member('TECHNICAL_MANAGER', [project.id]);
    expect((await manager.get(`/projects/${project.id}/delete/preview`)).status).toBe(403);
    const reply = await manager.delete(`/projects/${project.id}`);
    expect(reply.status).toBe(403);
    expect(reply.body).toMatchObject({ code: 'FORBIDDEN' });
    expect(await db.prisma.project.count({ where: { id: project.id } })).toBe(1);
  });

  it('refuses with 409 PROJECT_BUSY while a sync of the project holds its lock', async () => {
    const project = await createProject(db.prisma, { status: 'ACTIVE' });
    const sync = new pg.Client({ connectionString: db.url });
    await sync.connect();
    try {
      await sync.query('BEGIN');
      await sync.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`sync:${project.id}:MS`]);
      const reply = await admin.delete(`/projects/${project.id}`);
      expect(reply.status).toBe(409);
      expect(reply.body).toMatchObject({ code: 'PROJECT_BUSY' });
      await sync.query('COMMIT');
    } finally {
      await sync.end();
    }
    expect(await db.prisma.project.count({ where: { id: project.id } })).toBe(1);
    expect((await admin.delete(`/projects/${project.id}`)).status).toBe(204);
  });
});
