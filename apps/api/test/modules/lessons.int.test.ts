import { randomUUID } from 'node:crypto';
import { LessonSchema, type ProblemDetails } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import { USERS, as, body, lessonsHarness, url, type ListBody, type RoleKey } from './lessons-harness';

describe('lessons learned against real PostgreSQL', () => {
  const { http, publish, read, review, database, projectIds } = lessonsHarness();

  it('lets the author add, read, change and delete a draft; stored without a project, the author is the session user', async () => {
    const created = await http().post(url).set(as('admin', true)).send(body());
    expect(created.status).toBe(201);
    const lesson = LessonSchema.parse(created.body);
    expect(created.body).not.toHaveProperty('projectId');
    expect(lesson.author).toEqual({ id: USERS.get('ADMIN')?.id, name: 'ADMIN' });
    expect(lesson.date).toBe('2026-10-01');
    expect((await database().lesson.findUniqueOrThrow({ where: { id: lesson.id } })).projectId).toBeNull();
    expect(lesson).toMatchObject({ status: 'DRAFT', changePending: false, pendingChange: null });
    expect((await read(lesson.id, 'admin')).id).toBe(lesson.id);
    for (const role of ['viewer', 'tm'] as const)
      expect((await http().get(`${url}/${lesson.id}`).set(as(role))).status, role).toBe(404);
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
    const audit = await database().auditLog.findMany({ where: { entityId: lesson.id }, orderBy: { createdAt: 'asc' } });
    expect(audit.map(({ action, entityType, projectId, actorId }) => ({ action, entityType, projectId, actorId }))).toEqual(
      ['lesson.created', 'lesson.updated', 'lesson.deleted'].map((action) => ({ action, entityType: 'lesson', projectId: null, actorId: USERS.get('ADMIN')?.id })),
    );
    expect(audit[1]).toMatchObject({ before: { title: 'Crane clash', date: '2026-10-01' }, after: { title: 'Renamed', date: '2026-10-05' } });
    expect(audit[2]?.before).toMatchObject({ title: 'Renamed', description: 'Cranes overlapped.' });
  });

  it('refuses a viewer to write and everybody but an admin to review (403), and validates the body (400)', async () => {
    const one = `${url}/${randomUUID()}`;
    expect((await http().post(url).set(as('viewer', true)).send(body())).status).toBe(403);
    expect((await http().delete(one).set(as('viewer', true))).status).toBe(403);
    expect((await http().post(`${one}/submit`).set(as('viewer', true))).status).toBe(403);
    expect((await http().put(`${one}/change`).set(as('viewer', true)).send(body())).status).toBe(403);
    for (const role of ['tm', 'engineer', 'viewer'] as const)
      expect((await http().post(`${one}/review`).set(as(role, true)).send({ decision: 'approve', expectedUpdatedAt: '2026-01-01T00:00:00.000Z' })).status, role).toBe(403);
    expect((await review(randomUUID(), { decision: 'return', note: ' ' })).status).toBe(400);
    expect((await http().post(url).set(as('admin', true)).send(body({ title: '' }))).status).toBe(400);
    expect((await http().post(url).set(as('admin', true)).send({ ...body(), author: 'x' })).status).toBe(400);
    expect((await http().post(url).set(as('admin', true)).send({ ...body(), projectId: projectIds()[0] })).status).toBe(400);
    expect((await http().patch(`${url}/${randomUUID()}`).set(as('admin', true)).send({})).status).toBe(400);
  });

  it('is company-wide: a member of no project reads, changes keep the hidden link, old project routes are gone', async () => {
    const legacy = await database().lesson.create({
      data: { projectId: projectIds()[1], title: 'Old project lesson', date: new Date('2026-09-01'), description: 'd', recommendation: 'r', authorId: USERS.get('ADMIN')?.id ?? '', status: 'APPROVED' },
    });
    const listed = (await http().get(url).set(as('viewer'))).body as ListBody;
    expect(listed.items.map((l) => l.title)).toEqual(['Old project lesson']);
    expect((await http().get(`${url}/${legacy.id}`).set(as('viewer'))).status).toBe(200);
    expect((await http().put(`${url}/${legacy.id}/change`).set(as('engineer', true)).send(body({ title: 'Renamed' }))).status).toBe(200);
    expect((await review(legacy.id, { decision: 'approve' })).status).toBe(200);
    expect((await read(legacy.id, 'viewer')).title).toBe('Renamed');
    expect((await database().lesson.findUniqueOrThrow({ where: { id: legacy.id } })).projectId).toBe(projectIds()[1]);
    expect((await http().get(`/api/projects/${projectIds()[0]}/lessons`).set(as('admin'))).status).toBe(404);
    expect((await http().post(`/api/projects/${projectIds()[0]}/lessons`).set(as('admin', true)).send(body())).status).toBe(404);
    expect((await http().get(`${url}?projectIds=${projectIds()[0]}`).set(as('admin'))).status).toBe(400);
    const res = await http().get(`${url}/not-a-uuid`).set(as('admin'));
    expect(res.status).toBe(404);
    expect((res.body as ProblemDetails).code).toBe('NOT_FOUND');
  });

  it('lists with search, date range, sort and paging over every lesson', async () => {
    await publish({ title: 'Concrete cracks', date: '2026-08-01', recommendation: 'Cure longer' });
    await publish({ title: 'Crane clash', date: '2026-10-01' });
    const list = async (path: string, role: RoleKey = 'admin') =>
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
