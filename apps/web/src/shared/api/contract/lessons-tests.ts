import { describe, expect, it } from 'vitest';
import { expectProblem, type Clients } from './helpers';

/**
 * Lessons learned: company-wide (D46), no project in the path, the body or the answer. Admins write, every signed-in
 * user reads, the author and times come from the server.
 */
export function describeLessons(clients: Clients): void {
  const { admin, tm, engineer, viewer } = clients;
  const input = {
    title: 'Agree the sample approval before shop drawings',
    date: '2026-10-05',
    description: 'Drawings were rejected because the sample was not approved.',
    recommendation: 'Plan the sample approval four weeks earlier.',
  };
  let lessonId = '';

  describe('lessons learned', () => {
    it('lets an admin add a lesson with the author and times set by the server', async () => {
      const lesson = await admin.createLesson(input);
      lessonId = lesson.id;
      expect(lesson).toMatchObject(input);
      expect(lesson).not.toHaveProperty('projectId');
      expect(lesson.author.id).toBeTruthy();
      expect(lesson.createdAt).toBe(lesson.updatedAt);
    });

    it('refuses writes to everybody else', async () => {
      for (const client of [tm, engineer, viewer]) {
        await expectProblem(client.createLesson(input), 403, 'FORBIDDEN');
        await expectProblem(client.updateLesson(lessonId, { title: 'x' }), 403, 'FORBIDDEN');
        await expectProblem(client.deleteLesson(lessonId), 403, 'FORBIDDEN');
      }
    });

    it('lets every role read a lesson, one and in the list', async () => {
      for (const client of [admin, tm, engineer, viewer]) {
        expect((await client.getLesson(lessonId)).title).toBe(input.title);
        const all = await client.listLessons({ pageSize: 100 });
        expect(all.items.map((l) => l.id)).toContain(lessonId);
      }
    });

    it('searches title, description and recommendation, filters by date and sorts newest first', async () => {
      const older = await admin.createLesson({
        ...input,
        title: 'Older lesson',
        date: '2026-01-15',
        recommendation: 'Unique-recommendation-word',
      });
      const all = await viewer.listLessons({ pageSize: 100 });
      const dates = all.items.map((l) => l.date);
      expect(dates).toEqual([...dates].sort().reverse());
      const byText = await viewer.listLessons({ q: 'unique-recommendation' });
      expect(byText.items.map((l) => l.id)).toEqual([older.id]);
      const recent = await viewer.listLessons({ dateFrom: '2026-06-01', pageSize: 100 });
      expect(recent.items.map((l) => l.id)).not.toContain(older.id);
      await expectProblem(
        viewer.listLessons({ dateFrom: '2026-12-01', dateTo: '2026-01-01' }),
        400,
        'VALIDATION_FAILED',
      );
      await admin.deleteLesson(older.id);
    });

    it('updates the sent fields only and moves updatedAt', async () => {
      const before = await admin.getLesson(lessonId);
      const changed = await admin.updateLesson(lessonId, { title: 'Renamed' });
      expect(changed).toMatchObject({ title: 'Renamed', description: input.description });
      expect(changed.author).toEqual(before.author);
      expect(changed.updatedAt >= before.updatedAt).toBe(true);
    });

    it('rejects invalid bodies', async () => {
      for (const body of [
        { ...input, title: '' },
        { ...input, description: 'x'.repeat(4001) },
        { ...input, date: '2026-13-40' },
      ])
        await expectProblem(admin.createLesson(body), 400, 'VALIDATION_FAILED');
      await expectProblem(admin.updateLesson(lessonId, {}), 400, 'VALIDATION_FAILED');
    });

    it('answers 404 for an unknown lesson', async () => {
      for (const client of [admin, viewer])
        await expectProblem(client.getLesson('nope'), 404, 'NOT_FOUND');
      await expectProblem(admin.updateLesson('nope', { title: 'x' }), 404, 'NOT_FOUND');
      await expectProblem(admin.deleteLesson('nope'), 404, 'NOT_FOUND');
    });

    it('deletes a lesson', async () => {
      await admin.deleteLesson(lessonId);
      await expectProblem(admin.getLesson(lessonId), 404, 'NOT_FOUND');
    });
  });
}
