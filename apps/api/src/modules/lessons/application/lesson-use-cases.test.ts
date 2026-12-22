import { describe, expect, it } from 'vitest';
import { admin, approved, author, lessonApp, other, submitted, text } from './lessons.fakes.fixture';

describe('lesson use cases (company-wide D46, management review ADR-0022)', () => {
  it('a new lesson is a draft of the session user; the author reads, changes and deletes it', async () => {
    const app = lessonApp();
    const made = await app.add.execute(text, author);
    expect(made).toMatchObject({ ...text, author: { id: 'author' }, status: 'DRAFT', changePending: false });
    expect(await app.get.execute(made.id, author)).toEqual(made);
    expect(await app.change.execute(made.id, { title: 'New' }, author)).toMatchObject({ title: 'New', description: 'd' });
    await app.remove.execute(made.id, author);
    await expect(app.get.execute(made.id, author)).rejects.toMatchObject({ code: 'LESSON_NOT_FOUND' });
  });

  it('a lesson the caller may not see is not found, for reading and for every action', async () => {
    const app = lessonApp();
    const { id } = await app.add.execute(text, author);
    const missing = { code: 'LESSON_NOT_FOUND' };
    for (const actor of [other, admin]) {
      await expect(app.get.execute(id, actor)).rejects.toMatchObject(missing);
      await expect(app.change.execute(id, { title: 'x' }, actor)).rejects.toMatchObject(missing);
      await expect(app.remove.execute(id, actor)).rejects.toMatchObject(missing);
      await expect(app.submit.execute(id, actor)).rejects.toMatchObject(missing);
    }
    await expect(app.change.execute('nope', { title: 'x' }, author)).rejects.toMatchObject(missing);
    expect(app.audit.entries.map((e) => e.action)).toEqual(['lesson.created']);
  });

  it('audits create, edit (changed fields only, old and new) and delete with the acting user (L5)', async () => {
    const app = lessonApp();
    const { id } = await app.add.execute(text, author);
    await app.change.execute(id, { title: 'New', date: '2026-10-02' }, author);
    await app.submit.execute(id, author);
    await app.remove.execute(id, admin);
    const last = { ...text, title: 'New', date: '2026-10-02', status: 'IN_REVIEW' };
    expect(app.audit.entries).toEqual([
      { actorId: 'author', action: 'lesson.created', entityType: 'lesson', entityId: id, projectId: null, before: null, after: text },
      { actorId: 'author', action: 'lesson.updated', entityType: 'lesson', entityId: id, projectId: null, before: { title: 'Crane', date: '2026-10-01' }, after: { title: 'New', date: '2026-10-02' } },
      { actorId: 'author', action: 'lesson.submitted', entityType: 'lesson', entityId: id, projectId: null, before: { status: 'DRAFT' }, after: { status: 'IN_REVIEW' } },
      { actorId: 'admin', action: 'lesson.deleted', entityType: 'lesson', entityId: id, projectId: null, before: last, after: null },
    ]);
  });

  it('locks a lesson that waits or is approved', async () => {
    const app = lessonApp();
    const waiting = await submitted(app);
    await expect(app.change.execute(waiting, { title: 'x' }, author)).rejects.toMatchObject({ code: 'LESSON_REVIEW_STATE' });
    const locked = await approved(app);
    for (const actor of [author, admin])
      await expect(app.change.execute(locked, { title: 'x' }, actor)).rejects.toMatchObject({ code: 'LESSON_REVIEW_STATE' });
    await expect(app.remove.execute(locked, author)).rejects.toMatchObject({ code: 'LESSON_REVIEW_STATE' });
    await expect(app.remove.execute(locked, other)).rejects.toMatchObject({ code: 'LESSON_NOT_YOURS' });
  });

  it('lists what the viewer may see, with the filters passed through, a true total and paging defaults', async () => {
    const app = lessonApp();
    await app.add.execute(text, author);
    const waiting = await submitted(app);
    const open = await approved(app);
    const idsFor = async (viewer: typeof admin, review?: 'waiting') =>
      (await app.list.execute({ review }, viewer)).items.map((l) => l.id);
    expect(await idsFor(author)).toHaveLength(3);
    expect(await idsFor(other)).toEqual([open]);
    expect(await idsFor(admin)).toEqual([waiting, open]);
    expect(await idsFor(admin, 'waiting')).toEqual([waiting]);
    const page = await app.list.execute({ q: 'crane', page: 1 }, other);
    expect(page).toMatchObject({ page: 1, pageSize: 50, total: 1, totalPages: 1 });
    expect(app.lessons.lastQuery).toEqual({ q: 'crane' });
  });
});
