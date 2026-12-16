import { LessonSchema, type ProblemDetails } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import { as, body, lessonsHarness, url, type ListBody, type RoleKey } from './lessons-harness';

/** Management review (ADR-0022): visibility in the query, the steps of a lesson and of a proposed change, races. */
describe('lessons learned: management review against real PostgreSQL', () => {
  const { http, publish, read, review, database } = lessonsHarness();

  it('counts and pages only what the caller may see; review=waiting lists what an admin must decide', async () => {
    const post = async (title: string, by: RoleKey) =>
      LessonSchema.parse((await http().post(url).set(as(by, true)).send(body({ title }))).body).id;
    const list = async (query: string, role: RoleKey) =>
      (await http().get(`${url}?${query}`).set(as(role))).body as ListBody;
    const titles = async (query: string, role: RoleKey) => (await list(query, role)).items.map((l) => l.title).sort();
    const open = await publish({ title: 'Approved' });
    await post('Engineer draft', 'engineer');
    const waiting = await post('Engineer waiting', 'engineer');
    await http().post(`${url}/${waiting}/submit`).set(as('engineer', true));
    await post('Admin draft', 'admin');
    expect(await titles('', 'viewer')).toEqual(['Approved']);
    expect(await titles('', 'tm')).toEqual(['Approved']);
    expect(await titles('', 'engineer')).toEqual(['Approved', 'Engineer draft', 'Engineer waiting']);
    expect(await titles('', 'admin')).toEqual(['Admin draft', 'Approved', 'Engineer waiting']);
    expect(await list('pageSize=1&page=1', 'viewer')).toMatchObject({ total: 1, totalPages: 1 });
    expect(await list('pageSize=2&page=2', 'engineer')).toMatchObject({ total: 3, totalPages: 2 });
    expect(await titles('review=waiting', 'admin')).toEqual(['Engineer waiting']);
    await http().put(`${url}/${open.id}/change`).set(as('tm', true)).send(body({ title: 'Better' }));
    expect(await titles('review=waiting', 'admin')).toEqual(['Approved', 'Engineer waiting']);
    expect(await titles('review=waiting', 'tm')).toEqual(['Approved']);
    expect(await titles('review=waiting', 'viewer')).toEqual([]);
  });

  it('submit, return with a note, edit, resubmit, approve; locked afterwards; every step audited', async () => {
    const id = LessonSchema.parse((await http().post(url).set(as('engineer', true)).send(body())).body).id;
    const submit = () => http().post(`${url}/${id}/submit`).set(as('engineer', true));
    const edit = (title: string, role: RoleKey = 'engineer') =>
      http().patch(`${url}/${id}`).set(as(role, true)).send({ title });
    expect(LessonSchema.parse((await submit()).body).status).toBe('IN_REVIEW');
    const locked = await edit('x');
    expect(locked.status).toBe(409);
    expect((locked.body as ProblemDetails).errors?.[0]?.code).toBe('LESSON_REVIEW_STATE');
    const returned = LessonSchema.parse((await review(id, { decision: 'return', note: 'Which crane?' })).body);
    expect(returned).toMatchObject({ status: 'CHANGES_REQUESTED', reviewNote: 'Which crane?', reviewedBy: { name: 'ADMIN' } });
    expect((await edit('x', 'admin')).status).toBe(403);
    expect((await edit('Tower crane')).status).toBe(200);
    await submit();
    expect(LessonSchema.parse((await review(id, { decision: 'approve' })).body)).toMatchObject({ status: 'APPROVED', reviewNote: null });
    expect((await read(id, 'viewer')).title).toBe('Tower crane');
    expect((await review(id, { decision: 'approve' })).status).toBe(409);
    expect((await http().delete(`${url}/${id}`).set(as('engineer', true))).status).toBe(409);
    expect((await http().delete(`${url}/${id}`).set(as('tm', true))).status).toBe(403);
    const audit = await database().auditLog.findMany({ where: { entityId: id }, orderBy: { createdAt: 'asc' } });
    expect(audit.map((a) => a.action)).toEqual(
      ['created', 'submitted', 'returned', 'updated', 'submitted', 'approved'].map((step) => `lesson.${step}`),
    );
    expect(audit[2]?.after).toEqual({ status: 'CHANGES_REQUESTED', note: 'Which crane?' });
  });

  it('a proposed change stays beside the approved text until an admin approves it', async () => {
    const { id } = await publish();
    const propose = (title: string, role: RoleKey = 'tm') =>
      http().put(`${url}/${id}/change`).set(as(role, true)).send(body({ title }));
    expect(LessonSchema.parse((await propose('Second')).body).pendingChange).toMatchObject({ title: 'Second', status: 'IN_REVIEW' });
    expect(await read(id, 'engineer')).toMatchObject({ title: 'Crane clash', changePending: true, pendingChange: null });
    expect((await propose('Mine', 'engineer')).status).toBe(409);
    await review(id, { decision: 'return', note: 'Say why' });
    expect((await read(id, 'tm')).pendingChange).toMatchObject({ status: 'CHANGES_REQUESTED', reviewNote: 'Say why' });
    expect((await http().delete(`${url}/${id}/change`).set(as('engineer', true))).status).toBe(403);
    await propose('Third');
    const { updatedAt } = await read(id, 'admin');
    expect((await review(id, { decision: 'approve', expectedUpdatedAt: '2026-01-01T00:00:00.000Z' })).status).toBe(409);
    expect(LessonSchema.parse((await review(id, { decision: 'approve', expectedUpdatedAt: updatedAt })).body)).toMatchObject({ title: 'Third', changePending: false });
    await propose('Fourth');
    const withdrawn = await http().delete(`${url}/${id}/change`).set(as('tm', true));
    expect(LessonSchema.parse(withdrawn.body)).toMatchObject({ title: 'Third', changePending: false });
    const audit = await database().auditLog.findMany({ where: { entityId: id, action: 'lesson.change_approved' } });
    expect(audit[0]).toMatchObject({ before: { title: 'Crane clash' }, after: { title: 'Third' } });
  });

  it('two admins at once: one decision wins, the other gets 409', async () => {
    const id = LessonSchema.parse((await http().post(url).set(as('engineer', true)).send(body())).body).id;
    await http().post(`${url}/${id}/submit`).set(as('engineer', true));
    const answers = await Promise.all([review(id, { decision: 'approve' }), review(id, { decision: 'return', note: 'n' })]);
    expect(answers.map((a) => a.status).sort()).toEqual([200, 409]);
    const decided = await database().auditLog.count({ where: { entityId: id, action: { in: ['lesson.approved', 'lesson.returned'] } } });
    expect(decided).toBe(1);
  });
});
