import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CreatedUserSchema } from '@innovo/contracts';
import { UNIFIED_MS_V1 } from '@innovo/importer';
import { buildUnifiedWorkbook, msSampleRows } from '@innovo/importer/fixtures';
import type { INestApplication } from '@nestjs/common';
import { createProject } from '../db/factories';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { NEW_PASSWORD, seedAdmin } from '../http/test-app';
import { startImportingApp } from '../importing/app';
import { AttackClient } from './attack-client';

/**
 * The attack world (penetration test, D63): the real API on the restricted api login (ADR-0019), real sessions, two ACTIVE
 * projects and a PENDING one, every role. P1 is "ours" (the tm / engineer / viewer belong to it); P2 belongs to an
 * outsider engineer only. Everything in P2 carries the marker `SECRET-P2` so a leak shows up in any reply text.
 */
export const P2_MARKER = 'SECRET-P2';
export const ROLE_KEYS = ['admin', 'tm', 'engineer', 'viewer'] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];
export const NON_ADMIN_ROLES = ['tm', 'engineer', 'viewer'] as const;
type Server = ReturnType<INestApplication['getHttpServer']>;

export interface WorldIds {
  readonly p1: string;
  readonly p1Code: string;
  readonly p2: string;
  readonly p2Code: string;
  readonly pending: string;
  readonly p1Submittal: string;
  readonly p2Submittal: string;
  readonly p1File: string;
  readonly p2File: string;
  readonly p1Run: string;
  readonly p2Run: string;
  readonly p1Attachment: string;
  readonly p2Attachment: string;
  readonly lesson: string;
  readonly issue: string;
  /** A throw-away viewer the attacks may rename, reset or disable. */
  readonly targetUser: string;
  readonly userIds: Readonly<Record<RoleKey | 'outsider', string>>;
}

export interface World {
  readonly db: TestDatabase;
  readonly app: INestApplication;
  readonly storagePath: string;
  readonly ids: WorldIds;
  readonly as: Readonly<Record<RoleKey | 'outsider', AttackClient>>;
  /** A new signed-out browser. */
  anonymous(label?: string): AttackClient;
  /** Signs in a fresh user (permanent password) and returns the client and the e-mail. */
  newUser(role: string, projectIds: string[]): Promise<{ client: AttackClient; email: string; id: string }>;
  /** Puts back what an attack may legitimately change (P1 status, memberships, user status), between attacks. */
  repair(): Promise<void>;
  close(): Promise<void>;
}

const STATUS_CODES = [['A', 'APPROVED'], ['B', 'APPROVED'], ['C', 'REJECTED'], ['D', 'REJECTED'], ['E', 'OTHER'], ['TR', 'OTHER'], ['UR', 'UNDER_REVIEW'], ['NS', 'NOT_SUBMITTED']] as const;
export const PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

export function workbookFor(code: string, name: string, rows: number, marker = ''): Uint8Array {
  const sample = msSampleRows().slice(0, rows);
  return buildUnifiedWorkbook({
    profile: UNIFIED_MS_V1,
    header: { name, code, client: 'C', consultant: 'K', mainContractor: 'M', reviewDaysRev0: 14, reviewDaysResubmission: 7 },
    rows: marker === '' ? sample : sample.map((row, i) => ({ fields: { ...row.fields, title: `${marker} title ${i}`, subcontractor: `${marker} Subcon` } })),
  });
}

async function seedTemplate(db: TestDatabase): Promise<void> {
  const template = await db.prisma.templateVersion.create({ data: { code: 'unified-v1', name: 'T' } });
  const set = await db.prisma.referenceSet.create({ data: { templateVersionId: template.id, scopeKey: 'TEMPLATE' } });
  await db.prisma.statusCode.createMany({ data: STATUS_CODES.map(([code, category], seq) => ({ referenceSetId: set.id, code, description: code, category, seq })) });
}

const idOf = (value: unknown): string => {
  const id = (value as { id?: unknown } | null)?.id;
  if (typeof id !== 'string') throw new TypeError(`no id in ${JSON.stringify(value)}`);
  return id;
};
const firstItemId = (value: unknown): string => idOf((value as { items: unknown[] }).items[0]);

async function signInAdmin(server: Server, db: TestDatabase): Promise<AttackClient> {
  const temporary = await seedAdmin(db.prisma);
  const admin = new AttackClient(server, 'admin');
  await admin.login('admin@innovogroup.com', temporary);
  const changed = await admin.post('/auth/change-password', { currentPassword: temporary, newPassword: NEW_PASSWORD });
  if (changed.status >= 300) throw new TypeError(`admin setup failed: ${changed.status} ${changed.text}`);
  return admin;
}

async function makeUser(server: Server, admin: AttackClient, role: string, projectIds: string[]) {
  const email = `${role.toLowerCase().replace('_', '')}${Math.random().toString(36).slice(2, 8)}@innovogroup.com`;
  const reply = await admin.post('/users', { email, name: `Pen ${role}`, role, projectIds });
  if (reply.status !== 201) throw new TypeError(`create user failed: ${reply.status} ${reply.text}`);
  const created = CreatedUserSchema.parse(reply.json);
  const client = new AttackClient(server, role);
  await client.login(email, created.temporaryPassword);
  await client.post('/auth/change-password', { currentPassword: created.temporaryPassword, newPassword: NEW_PASSWORD });
  return { client, email, id: created.user.id };
}

/**
 * The Import page's two steps (D30): analyse the workbook, then commit it with what the analysis read (`commit` overrides).
 * Answers the analysis when it was refused or failed (no upload id), else the commit.
 */
export async function importLog(client: AttackClient, name: string, bytes: Uint8Array, commit: Record<string, unknown> = {}) {
  const analysis = await client.upload('/imports/analyse', [{ name, bytes }]);
  const body = analysis.json as { uploadId?: unknown; logType?: unknown; project?: { code: string | null; name: string | null } | null } | null;
  if (analysis.status !== 200 || typeof body?.uploadId !== 'string') return analysis;
  const project = body.project ?? null;
  return client.post(`/imports/${body.uploadId}/commit`, {
    logType: body.logType,
    ...(project?.code ? { projectCode: project.code } : {}),
    ...(project?.name ? { projectName: project.name } : {}),
    ...commit,
  });
}

/** Imports the project's log; answers the ids of its file and run. */
async function uploadLog(admin: AttackClient, code: string, name: string, marker: string): Promise<{ file: string; run: string }> {
  const reply = await importLog(admin, `${code}.xlsx`, workbookFor(code, name, 12, marker));
  if (reply.status !== 202) throw new TypeError(`upload failed: ${reply.status} ${reply.text}`);
  const run = reply.json as { id: string; fileId: string };
  return { file: run.fileId, run: run.id };
}

async function projectObjects(admin: AttackClient, projectId: string, log: { file: string; run: string }) {
  const submittal = firstItemId((await admin.get(`/projects/${projectId}/submittals?logType=MS`)).json);
  const attached = await admin.upload(`/projects/${projectId}/submittals/${submittal}/attachments`, [{ name: 'note.pdf', bytes: PDF_BYTES, type: 'application/pdf' }]);
  await admin.post(`/projects/${projectId}/submittals/${submittal}/comments`, { body: `comment of ${projectId}` });
  return { submittal, file: log.file, run: log.run, attachment: idOf(attached.json) };
}

/** An approved lesson, which every role reads (ADR-0022). */
export async function publishLesson(admin: AttackClient, text: Record<string, string>): Promise<string> {
  const id = idOf((await admin.post('/lessons', text)).json);
  const { updatedAt } = (await admin.post(`/lessons/${id}/submit`, {})).json as { updatedAt: string };
  const reply = await admin.post(`/lessons/${id}/review`, { decision: 'approve', expectedUpdatedAt: updatedAt });
  if (reply.status !== 200) throw new TypeError(`lesson not approved: ${reply.status} ${reply.text}`);
  return id;
}

interface Seeded {
  readonly ids: WorldIds;
  readonly clients: Record<RoleKey | 'outsider', AttackClient>;
  readonly memberships: readonly { projectId: string; userId: string }[];
}


async function seedProjects(db: TestDatabase, admin: AttackClient) {
  const p1 = await createProject(db.prisma, { code: 'i901', name: 'Our Tower' });
  const p2 = await createProject(db.prisma, { code: 'i902', name: `${P2_MARKER} Tower` });
  const pending = await createProject(db.prisma, { code: 'i903', name: `${P2_MARKER} Pending`, status: 'PENDING' });
  const log1 = await uploadLog(admin, 'i901', 'Our Tower', '');
  const log2 = await uploadLog(admin, 'i902', `${P2_MARKER} Tower`, P2_MARKER);
  return { p1, p2, pending, o1: await projectObjects(admin, p1.id, log1), o2: await projectObjects(admin, p2.id, log2) };
}

async function seed(server: Server, db: TestDatabase, admin: AttackClient): Promise<Seeded> {
  await seedTemplate(db);
  const { p1, p2, pending, o1, o2 } = await seedProjects(db, admin);
  const tm = await makeUser(server, admin, 'TECHNICAL_MANAGER', [p1.id]);
  const engineer = await makeUser(server, admin, 'ENGINEER', [p1.id]);
  const viewer = await makeUser(server, admin, 'VIEWER', [p1.id]);
  const outsider = await makeUser(server, admin, 'ENGINEER', [p2.id]);
  const target = await makeUser(server, admin, 'VIEWER', [p1.id]);
  const lesson = await publishLesson(admin, { title: 'Lesson', date: '2026-10-01', description: 'd', recommendation: 'r' });
  const issue = idOf((await engineer.client.post('/issues', { type: 'CONCERN', title: 'Issue one' })).json);
  const ids: WorldIds = {
    p1: p1.id, p1Code: p1.code, p2: p2.id, p2Code: p2.code, pending: pending.id,
    p1Submittal: o1.submittal, p2Submittal: o2.submittal, p1File: o1.file, p2File: o2.file, p1Run: o1.run, p2Run: o2.run,
    p1Attachment: o1.attachment, p2Attachment: o2.attachment, lesson, issue, targetUser: target.id,
    userIds: { admin: idOf((await admin.get('/me')).json), tm: tm.id, engineer: engineer.id, viewer: viewer.id, outsider: outsider.id },
  };
  const memberships = [tm.id, engineer.id, viewer.id, target.id].map((userId) => ({ projectId: p1.id, userId }));
  const clients = { admin, tm: tm.client, engineer: engineer.client, viewer: viewer.client, outsider: outsider.client };
  return { ids, clients, memberships: [...memberships, { projectId: p2.id, userId: outsider.id }] };
}

export async function startWorld(env: Record<string, string> = {}): Promise<World> {
  const db = await startTestDatabase();
  const storagePath = mkdtempSync(join(tmpdir(), 'innovo-pen-'));
  const testApp = await startImportingApp(db.apiUrl, { STORAGE_LOCAL_PATH: storagePath, ...env });
  const server = testApp.app.getHttpServer() as Server;
  const admin = await signInAdmin(server, db);
  const { ids, clients, memberships } = await seed(server, db, admin);
  return {
    db, app: testApp.app, storagePath, ids, as: clients,
    anonymous: (label = 'anonymous') => new AttackClient(server, label),
    newUser: (role, projectIds) => makeUser(server, admin, role, projectIds),
    repair: async () => {
      await db.prisma.project.updateMany({ where: { id: { in: [ids.p1, ids.p2] } }, data: { status: 'ACTIVE' } });
      await db.prisma.projectMember.createMany({ data: [...memberships], skipDuplicates: true });
    },
    close: async () => {
      await testApp.close();
      await db.stop();
      rmSync(storagePath, { recursive: true, force: true });
    },
  };
}
