import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startWorld, type World } from './world';

/**
 * OWASP A01 Broken access control, owner rule of 21 Dec 2026: every signed-in user reads Issues and Lessons learned;
 * engineers, Technical Managers and admins create them, a viewer only reads; only an admin edits, closes or reopens an
 * existing issue; a lesson's author still edits and submits
 * their own draft or returned lesson, and deletes it only while it is one.
 */
const lesson = { title: 'Crane clash', date: '2026-10-01', description: 'Cranes overlapped.', recommendation: 'Plan lifts together.' };
const idOf = (json: unknown): string => (json as { id: string }).id;

describe('issue and lesson edits (A01)', () => {
  let world: World;

  beforeAll(async () => {
    world = await startWorld();
  }, 300_000);
  afterAll(async () => {
    await world?.close();
  });

  it('a viewer reads issues and lessons but cannot raise either (403)', async () => {
    const { viewer } = world.as;
    expect((await viewer.post('/issues', { type: 'CONCERN', title: 'Raised by a viewer' })).status).toBe(403);
    expect((await viewer.post('/lessons', lesson)).status).toBe(403);
    expect(await world.db.prisma.issue.count({ where: { title: 'Raised by a viewer' } })).toBe(0);
    expect(await world.db.prisma.lesson.count({ where: { title: lesson.title } })).toBe(0);
    expect((await viewer.get('/issues')).status).toBe(200);
    expect((await viewer.get('/lessons')).status).toBe(200);
  });

  it('an engineer creates an issue but cannot edit it, even their own (403); an admin edits and closes it (200)', async () => {
    const { engineer, tm, viewer, admin } = world.as;
    const created = await engineer.post('/issues', { type: 'CONCERN', title: 'Crane clash' });
    expect(created.status).toBe(201);
    const id = idOf(created.json);
    for (const client of [engineer, tm, viewer]) {
      expect((await client.patch(`/issues/${id}`, { status: 'CLOSED' })).status, client.label).toBe(403);
      expect((await client.patch(`/issues/${id}`, { title: 'Renamed' })).status, client.label).toBe(403);
    }
    expect((await world.db.prisma.issue.findUniqueOrThrow({ where: { id } })).status).toBe('OPEN');
    const closed = await admin.patch(`/issues/${id}`, { status: 'CLOSED', title: 'Crane clash B2' });
    expect(closed.status).toBe(200);
    expect(closed.json).toMatchObject({ status: 'CLOSED', title: 'Crane clash B2' });
    expect((await viewer.get('/issues')).status).toBe(200);
  });

  it('the author edits and submits their own draft lesson; nobody else edits it; in review it is the admin who deletes', async () => {
    const author = await world.newUser('ENGINEER', [world.ids.p1]);
    const created = await author.client.post('/lessons', lesson);
    expect(created.status).toBe(201);
    const id = idOf(created.json);
    const edited = await author.client.patch(`/lessons/${id}`, { title: 'Tower crane clash' });
    expect(edited.status).toBe(200);
    expect(edited.json).toMatchObject({ title: 'Tower crane clash', status: 'DRAFT' });
    // Another engineer does not even see a draft; an admin sees it only once submitted, and never edits its text.
    expect((await world.as.engineer.patch(`/lessons/${id}`, { title: 'x' })).status).toBe(404);
    expect((await author.client.post(`/lessons/${id}/submit`)).status).toBe(200);
    expect((await world.as.admin.patch(`/lessons/${id}`, { title: 'x' })).status).toBe(409);
    expect((await author.client.del(`/lessons/${id}`)).status).toBe(409);
    expect((await world.as.admin.del(`/lessons/${id}`)).status).toBe(204);
  });
});
