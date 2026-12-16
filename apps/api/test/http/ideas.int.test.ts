import { CreatedUserSchema, IdeaCommentListSchema, IdeaCommentSchema, IdeaPageSchema, IdeaSchema, type ProblemDetails, type Role } from '@innovo/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { NEW_PASSWORD, adminClient, startTestApp, type Reply, type TestApp, type TestClient } from './test-app';

/**
 * The Ideas board against PostgreSQL on the restricted login (ADR-0019, ADR-0021): real sessions, so the row-level
 * security of the votes (a user writes only their own) is part of every request.
 */
const UNKNOWN = '00000000-0000-4000-8000-000000000099';
const codeOf = (reply: Reply): string => (reply.body as ProblemDetails).code;

describe('ideas board (HTTP, PostgreSQL)', () => {
  let db: TestDatabase;
  let testApp: TestApp;
  let admin: TestClient;
  let engineer: TestClient;
  let tm: TestClient;
  let viewer: TestClient;

  const userOf = async (role: Role): Promise<TestClient> => {
    const email = `${role.toLowerCase()}@innovogroup.com`;
    const created = CreatedUserSchema.parse((await admin.post('/users', { email, name: role, role, projectIds: [] })).body);
    const client = testApp.client();
    await client.login(email, created.temporaryPassword);
    await client.post('/auth/change-password', { currentPassword: created.temporaryPassword, newPassword: NEW_PASSWORD });
    return client;
  };
  const postIdea = async (client: TestClient, title: string) =>
    IdeaSchema.parse((await client.post('/ideas', { title, description: 'Why it helps.' })).body);
  const titles = async (client: TestClient, query = ''): Promise<string[]> =>
    IdeaPageSchema.parse((await client.get(`/ideas${query}`)).body).items.map((i) => i.title);

  beforeAll(async () => {
    db = await startTestDatabase();
    testApp = await startTestApp(db.apiUrl);
  }, 180_000);
  afterAll(async () => {
    await testApp?.close();
    await db?.stop();
  });
  beforeEach(async () => {
    await db.reset();
    admin = await adminClient(testApp, db.prisma);
    engineer = await userOf('ENGINEER');
    tm = await userOf('TECHNICAL_MANAGER');
    viewer = await userOf('VIEWER');
  });

  it('lets everyone read and everyone but viewers write', async () => {
    const idea = await postIdea(engineer, 'Shared crane plan');
    expect(idea).toMatchObject({ status: 'NEW', category: null, author: { name: 'ENGINEER' }, canEdit: true, canDelete: true });
    for (const client of [admin, tm, viewer]) expect((await client.get(`/ideas/${idea.id}`)).status).toBe(200);
    expect(IdeaSchema.parse((await viewer.get(`/ideas/${idea.id}`)).body)).toMatchObject({ canEdit: false, canDelete: false });
    const refused = [
      await viewer.post('/ideas', { title: 'x', description: 'y' }),
      await viewer.put(`/ideas/${idea.id}/vote`, undefined),
      await viewer.post(`/ideas/${idea.id}/comments`, { text: 'x' }),
      await engineer.put(`/ideas/${idea.id}/status`, { status: 'ACCEPTED' }),
      await tm.put(`/ideas/${idea.id}/status`, { status: 'ACCEPTED' }),
    ];
    expect(refused.map((r) => r.status)).toEqual([403, 403, 403, 403, 403]);
    expect((await engineer.post('/ideas', { title: ' ', description: 'y' })).status).toBe(400);
    for (const id of ['not-a-uuid', UNKNOWN]) expect(codeOf(await engineer.get(`/ideas/${id}`))).toBe('NOT_FOUND');
  });

  it('locks the text for its author once an admin has set the status, and audits every change', async () => {
    const idea = await postIdea(engineer, 'Shared crane plan');
    expect(codeOf(await tm.patch(`/ideas/${idea.id}`, { title: 'Mine now' }))).toBe('FORBIDDEN');
    expect(codeOf(await tm.delete(`/ideas/${idea.id}`))).toBe('FORBIDDEN');
    expect((await engineer.patch(`/ideas/${idea.id}`, { category: 'Planning' })).status).toBe(200);
    const accepted = IdeaSchema.parse((await admin.put(`/ideas/${idea.id}/status`, { status: 'ACCEPTED', note: 'Next quarter' })).body);
    expect(accepted).toMatchObject({ status: 'ACCEPTED', statusNote: 'Next quarter' });
    expect(codeOf(await engineer.patch(`/ideas/${idea.id}`, { title: 'Late' }))).toBe('CONFLICT');
    expect(codeOf(await engineer.delete(`/ideas/${idea.id}`))).toBe('CONFLICT');
    await tm.put(`/ideas/${idea.id}/vote`, undefined);
    await tm.post(`/ideas/${idea.id}/comments`, { text: 'Good' });
    expect((await admin.delete(`/ideas/${idea.id}`)).status).toBe(204);
    expect(await db.prisma.ideaComment.count()).toBe(0);
    expect(await db.prisma.ideaVote.count()).toBe(0);
    const audit = await db.prisma.auditLog.findMany({ where: { entityId: idea.id }, orderBy: { createdAt: 'asc' } });
    expect(audit.map((a) => a.action)).toEqual(['idea.created', 'idea.updated', 'idea.status_changed', 'idea.deleted']);
    expect(audit[3]?.before).toMatchObject({ title: 'Shared crane plan', category: 'Planning', status: 'ACCEPTED' });
  });

  it('keeps one vote per user, both ways idempotent, also when two requests arrive together', async () => {
    const { id } = await postIdea(engineer, 'Shared crane plan');
    const both = await Promise.all([tm.put(`/ideas/${id}/vote`, undefined), tm.put(`/ideas/${id}/vote`, undefined)]);
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    expect(IdeaSchema.parse((await tm.get(`/ideas/${id}`)).body)).toMatchObject({ voteCount: 1, votedByMe: true });
    expect(IdeaSchema.parse((await engineer.get(`/ideas/${id}`)).body)).toMatchObject({ voteCount: 1, votedByMe: false });
    for (const voteCount of [0, 0])
      expect(IdeaSchema.parse((await tm.delete(`/ideas/${id}/vote`)).body)).toMatchObject({ voteCount, votedByMe: false });
    expect(codeOf(await tm.put(`/ideas/${UNKNOWN}/vote`, undefined))).toBe('NOT_FOUND');
  });

  it('lists comments newest last; the author or an admin deletes one', async () => {
    const { id } = await postIdea(engineer, 'Shared crane plan');
    const comment = async (client: TestClient, text: string) =>
      IdeaCommentSchema.parse((await client.post(`/ideas/${id}/comments`, { text })).body);
    const first = await comment(engineer, 'First');
    const second = await comment(tm, 'Second');
    const listed = IdeaCommentListSchema.parse((await viewer.get(`/ideas/${id}/comments`)).body);
    expect(listed.items.map((c) => [c.text, c.canDelete])).toEqual([['First', false], ['Second', false]]);
    expect(codeOf(await tm.delete(`/ideas/${id}/comments/${first.id}`))).toBe('FORBIDDEN');
    const elsewhere = await postIdea(engineer, 'Another');
    expect(codeOf(await tm.delete(`/ideas/${elsewhere.id}/comments/${second.id}`))).toBe('NOT_FOUND');
    expect((await tm.delete(`/ideas/${id}/comments/${second.id}`)).status).toBe(204);
    expect((await admin.delete(`/ideas/${id}/comments/${first.id}`)).status).toBe(204);
    expect(await db.prisma.auditLog.count({ where: { action: 'idea.comment_deleted' } })).toBe(2);
  });

  it('orders by votes (ties: newest), filters by status, searches the title and pages', async () => {
    const first = await postIdea(engineer, 'Crane plan');
    await postIdea(engineer, 'Digital stamps');
    const third = await postIdea(engineer, 'Crane cameras');
    await tm.put(`/ideas/${first.id}/vote`, undefined);
    expect(await titles(viewer)).toEqual(['Crane plan', 'Crane cameras', 'Digital stamps']);
    expect(await titles(viewer, '?sort=-createdAt')).toEqual(['Crane cameras', 'Digital stamps', 'Crane plan']);
    expect(await titles(viewer, '?q=CRANE')).toEqual(['Crane plan', 'Crane cameras']);
    expect(await titles(viewer, '?pageSize=1&page=2')).toEqual(['Crane cameras']);
    await admin.put(`/ideas/${third.id}/status`, { status: 'DONE' });
    expect(await titles(viewer, '?status=DONE,REJECTED')).toEqual(['Crane cameras']);
    expect((await viewer.get('/ideas?sort=title')).status).toBe(400);
  });
});
