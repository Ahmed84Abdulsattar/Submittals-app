import { CreatedUserSchema } from '@innovo/contracts';
import { UNIFIED_MS_V1 } from '@innovo/importer';
import { buildUnifiedWorkbook, msSampleRows } from '@innovo/importer/fixtures';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { NEW_PASSWORD, adminClient, type TestApp, type TestClient } from '../http/test-app';
import { startImportingApp } from '../importing/app';
import { UploadClient } from '../importing/uploads';
import { createProject } from './factories';
import { startTestDatabase, type TestDatabase } from './test-database';

/**
 * ADR-0019 end to end: the API on the restricted login, real sessions. A member's upload runs the sync as the system
 * after the access checks; concurrent users of different projects only ever get their own rows.
 */
const DOMAIN = 'innovogroup.com';
const workbook = (code: string, rows: number): Uint8Array =>
  buildUnifiedWorkbook({
    profile: UNIFIED_MS_V1,
    header: { name: `Tower ${code}`, code, client: 'C', consultant: 'K', mainContractor: 'M', reviewDaysRev0: 21, reviewDaysResubmission: 7 },
    rows: msSampleRows().slice(0, rows),
  });

describe('row-level security through the API (restricted login)', () => {
  let db: TestDatabase;
  let testApp: TestApp;
  let admin: TestClient;

  beforeAll(async () => {
    db = await startTestDatabase();
    // The api-only login: SYSTEM is refused to it, so the member upload below needs no elevation (ADR-0019 A1, R3).
    testApp = await startImportingApp(db.apiUrl);
  }, 180_000);
  afterAll(async () => {
    await testApp?.close();
    await db?.stop();
  });
  beforeEach(async () => {
    await db.reset();
    admin = await adminClient(testApp, db.prisma);
    const template = await db.prisma.templateVersion.create({ data: { code: 'unified-v1', name: 'T' } });
    const set = await db.prisma.referenceSet.create({ data: { templateVersionId: template.id, scopeKey: 'TEMPLATE' } });
    const codes = [['A', 'APPROVED'], ['B', 'APPROVED'], ['C', 'REJECTED'], ['D', 'REJECTED'], ['E', 'OTHER'], ['TR', 'OTHER'], ['UR', 'UNDER_REVIEW'], ['NS', 'NOT_SUBMITTED']] as const;
    await db.prisma.statusCode.createMany({ data: codes.map(([code, category], seq) => ({ referenceSetId: set.id, code, description: code, category, seq })) });
  });

  async function engineerOf(projectIds: string[]): Promise<{ email: string }> {
    const email = `eng${Math.random().toString(36).slice(2, 8)}@${DOMAIN}`;
    const created = CreatedUserSchema.parse((await admin.post('/users', { email, name: 'E', role: 'ENGINEER', projectIds })).body);
    const client = testApp.client();
    await client.login(email, created.temporaryPassword);
    await client.post('/auth/change-password', { currentPassword: created.temporaryPassword, newPassword: NEW_PASSWORD });
    return { email };
  }

  async function upload(client: UploadClient, code: string, rows: number): Promise<void> {
    const analysed = await client.upload('/imports/analyse', workbook(code, rows), {}, `${code}.xlsx`);
    expect(analysed.status, JSON.stringify(analysed.body)).toBe(200);
    const committed = await client.send('post', `/imports/${String(analysed.body['uploadId'])}/commit`, { logType: 'MS', projectCode: code });
    expect(committed.status, JSON.stringify(committed.body)).toBe(202);
  }

  it("lets a member's upload update the project and its Lists, and keeps every user to their own projects", async () => {
    const a = await createProject(db.prisma, { code: 'i801', name: 'A' });
    const b = await createProject(db.prisma, { code: 'i802', name: 'B' });
    const engA = await UploadClient.signIn(testApp, (await engineerOf([a.id])).email);
    const engB = await UploadClient.signIn(testApp, (await engineerOf([b.id])).email);

    await upload(engA, 'i801', 30);
    await upload(engB, 'i802', 12);
    const projectA = await db.prisma.project.findUniqueOrThrow({ where: { id: a.id } });
    expect(projectA).toMatchObject({ name: 'Tower i801', reviewDaysRev0: 21 });
    expect(projectA.lastSyncedAt).not.toBeNull();
    expect(await db.prisma.referenceSet.count({ where: { projectId: a.id } })).toBe(1);

    // B's project is invisible to A's engineer: same answer as a project that does not exist.
    expect((await engA.send('get', `/projects/${b.id}/submittals?logType=MS`)).status).toBe(404);
    const refused = await engA.upload('/imports/analyse', workbook('i802', 5), {}, 'other.xlsx');
    const commit = await engA.send('post', `/imports/${String(refused.body['uploadId'])}/commit`, { logType: 'MS', projectCode: 'i802' });
    // Under RLS the code of a project the user cannot see is unknown to them: the answer is the one for a new code
    // (only an admin may add a project), exactly as for a code that does not exist; nothing is written to B.
    expect(commit.status).toBe(403);
    expect(await db.prisma.submittalRow.count({ where: { projectId: b.id } })).toBe(12);

    // Concurrent requests of the two users (same tick, same pool): each sees exactly its own rows.
    const registerOf = (client: UploadClient, id: string) => client.send('get', `/projects/${id}/submittals?logType=MS&pageSize=200`);
    const totalOf = (reply: { body: Record<string, unknown> }): unknown => reply.body['total'];
    const expected = [totalOf(await registerOf(engA, a.id)), totalOf(await registerOf(engB, b.id))];
    expect(expected[0]).not.toEqual(expected[1]);
    const replies = await Promise.all(
      Array.from({ length: 12 }, (_, n) => (n % 2 === 0 ? registerOf(engA, a.id) : registerOf(engB, b.id))),
    );
    replies.forEach((reply, n) => {
      expect(reply.status).toBe(200);
      expect(totalOf(reply), `request ${n}`).toEqual(expected[n % 2]);
    });
    const portfolio = await engA.send('get', '/projects');
    expect((portfolio.body as { items: { id: string }[] }).items.map((p) => p.id)).toEqual([a.id]);
  });
});
