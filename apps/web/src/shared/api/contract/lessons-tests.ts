import type { CreateLesson, Lesson, ReviewLesson } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import { expectProblem, type Clients } from './helpers';

/**
 * Lessons learned: company-wide (D46), no project in the path, the body or the answer; the author and times come from
 * the server. Management review (ADR-0022): everyone but a viewer writes, admins approve, everyone reads what is approved.
 */
export function describeLessons(clients: Clients): void {
  describeLessonBasics(clients);
  describeLessonReview(clients);
}

/** The admin's decision on the lesson as it is now. */
async function decide(admin: Clients['admin'], lessonId: string, decision: Omit<ReviewLesson, 'expectedUpdatedAt'>): Promise<Lesson> {
  const { updatedAt } = await admin.getLesson(lessonId);
  return admin.reviewLesson(lessonId, { ...decision, expectedUpdatedAt: updatedAt });
}

/** The lesson as it is now, approved by the admin. */
async function approve(admin: Clients['admin'], lessonId: string): Promise<Lesson> {
  return decide(admin, lessonId, { decision: 'approve' });
}

async function publish({ admin }: Clients, text: CreateLesson, author = admin): Promise<Lesson> {
  const { id } = await author.createLesson(text);
  await author.submitLesson(id);
  return approve(admin, id);
}

function describeLessonBasics(clients: Clients): void {
  const { admin, tm, engineer, viewer } = clients;
  const input = {
    title: 'Agree the sample approval before shop drawings',
    date: '2026-10-05',
    description: 'Drawings were rejected because the sample was not approved.',
    recommendation: 'Plan the sample approval four weeks earlier.',
  };
  let lessonId = '';

  describe('lessons learned', () => {
    it('adds a lesson as a draft, with the author and times set by the server', async () => {
      const lesson = await admin.createLesson(input);
      lessonId = lesson.id;
      expect(lesson).toMatchObject(input);
      expect(lesson).not.toHaveProperty('projectId');
      expect(lesson.author.id).toBeTruthy();
      expect(lesson.createdAt).toBe(lesson.updatedAt);
      expect(lesson).toMatchObject({ status: 'DRAFT', changePending: false, pendingChange: null });
    });

    it('refuses writes to a viewer, and reviews to everybody but an admin', async () => {
      await expectProblem(viewer.createLesson(input), 403, 'FORBIDDEN');
      await expectProblem(viewer.updateLesson(lessonId, { title: 'x' }), 403, 'FORBIDDEN');
      await expectProblem(viewer.deleteLesson(lessonId), 403, 'FORBIDDEN');
      await expectProblem(viewer.submitLesson(lessonId), 403, 'FORBIDDEN');
      await expectProblem(viewer.proposeLessonChange(lessonId, input), 403, 'FORBIDDEN');
      for (const client of [tm, engineer, viewer])
        await expectProblem(client.reviewLesson(lessonId, { decision: 'approve', expectedUpdatedAt: new Date().toISOString() }), 403, 'FORBIDDEN');
    });

    it('updates the sent fields only and moves updatedAt', async () => {
      const before = await admin.getLesson(lessonId);
      const changed = await admin.updateLesson(lessonId, { recommendation: 'Plan it five weeks earlier.' });
      expect(changed).toMatchObject({ title: input.title, recommendation: 'Plan it five weeks earlier.' });
      expect(changed.author).toEqual(before.author);
      expect(changed.updatedAt > before.updatedAt).toBe(true);
    });

    it('lets every role read an approved lesson, one and in the list', async () => {
      await admin.submitLesson(lessonId);
      expect((await approve(admin, lessonId)).status).toBe('APPROVED');
      for (const client of [admin, tm, engineer, viewer]) {
        expect((await client.getLesson(lessonId)).title).toBe(input.title);
        const all = await client.listLessons({ pageSize: 100 });
        expect(all.items.map((l) => l.id)).toContain(lessonId);
      }
    });

    it('searches title, description and recommendation, filters by date and sorts newest first', async () => {
      const older = await publish(clients, {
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

const reviewed: CreateLesson = {
  title: 'Contract lesson under review',
  date: '2026-10-07',
  description: 'The permit arrived after the pour.',
  recommendation: 'Ask for the permit first.',
};

/** ADR-0022: who sees and does what in each state. */
function describeLessonReview(clients: Clients): void {
  const { admin, tm, engineer, viewer } = clients;

  describe('lessons learned: management review', () => {
    it('keeps a draft to its author, shows a submitted lesson to admins, and an approved one to everybody', async () => {
      const { id } = await engineer.createLesson(reviewed);
      const visibleIn = async (client: Clients['admin']) =>
        (await client.listLessons({ q: reviewed.title })).total;
      for (const client of [admin, tm, viewer]) {
        await expectProblem(client.getLesson(id), 404, 'NOT_FOUND');
        expect(await visibleIn(client)).toBe(0);
      }
      expect(await visibleIn(engineer)).toBe(1);
      expect(await engineer.submitLesson(id)).toMatchObject({ status: 'IN_REVIEW' });
      expect((await admin.listLessons({ review: 'waiting', pageSize: 100 })).items.map((l) => l.id)).toContain(id);
      await expectProblem(tm.getLesson(id), 404, 'NOT_FOUND');
      await expectProblem(engineer.updateLesson(id, { title: 'x' }), 409, 'CONFLICT', 'LESSON_REVIEW_STATE');
      await approve(admin, id);
      expect(await viewer.getLesson(id)).toMatchObject({ status: 'APPROVED', reviewNote: null });
      expect((await viewer.getLesson(id)).reviewedBy?.id).toBeTruthy();
      await expectProblem(engineer.deleteLesson(id), 409, 'CONFLICT', 'LESSON_REVIEW_STATE');
      await admin.deleteLesson(id);
    });

    it('returns a lesson with a note; the author edits and resubmits it', async () => {
      const { id } = await engineer.createLesson(reviewed);
      await engineer.submitLesson(id);
      await expectProblem(decide(admin, id, { decision: 'return', note: ' ' }), 400, 'VALIDATION_FAILED');
      await decide(admin, id, { decision: 'return', note: 'Which permit?' });
      expect(await engineer.getLesson(id)).toMatchObject({ status: 'CHANGES_REQUESTED', reviewNote: 'Which permit?' });
      await expectProblem(admin.updateLesson(id, { title: 'x' }), 403, 'FORBIDDEN', 'LESSON_NOT_YOURS');
      await engineer.updateLesson(id, { title: 'The road permit' });
      expect(await engineer.submitLesson(id)).toMatchObject({ status: 'IN_REVIEW', reviewNote: null });
      await approve(admin, id);
      await expectProblem(approve(admin, id), 409, 'CONFLICT', 'LESSON_REVIEW_STATE');
      await admin.deleteLesson(id);
    });

    it('keeps a proposed change beside the approved text until an admin approves it', async () => {
      const { id } = await publish(clients, reviewed, engineer);
      const proposed = await tm.proposeLessonChange(id, { ...reviewed, recommendation: 'Ask for it in week one.' });
      expect(proposed).toMatchObject({ recommendation: reviewed.recommendation, changePending: true });
      expect(proposed.pendingChange?.recommendation).toBe('Ask for it in week one.');
      expect((await admin.getLesson(id)).pendingChange?.status).toBe('IN_REVIEW');
      for (const client of [engineer, viewer])
        expect(await client.getLesson(id)).toMatchObject({ changePending: true, pendingChange: null });
      await expectProblem(engineer.proposeLessonChange(id, reviewed), 409, 'CONFLICT', 'LESSON_REVIEW_STATE');
      await expectProblem(engineer.withdrawLessonChange(id), 403, 'FORBIDDEN', 'LESSON_NOT_YOURS');
      const read = await admin.getLesson(id);
      await decide(admin, id, { decision: 'return', note: 'Why week one?' });
      expect((await tm.getLesson(id)).pendingChange).toMatchObject({ status: 'CHANGES_REQUESTED', reviewNote: 'Why week one?' });
      await tm.proposeLessonChange(id, { ...reviewed, recommendation: 'Ask for it in week one, it takes a month.' });
      // The admin still has the first proposal on screen: approving that one must not publish the new text.
      const stale = admin.reviewLesson(id, { decision: 'approve', expectedUpdatedAt: read.updatedAt });
      await expectProblem(stale, 409, 'CONFLICT', 'LESSON_REVIEW_STATE');
      expect(await approve(admin, id)).toMatchObject({
        recommendation: 'Ask for it in week one, it takes a month.',
        changePending: false,
        pendingChange: null,
      });
      await tm.proposeLessonChange(id, reviewed);
      expect(await tm.withdrawLessonChange(id)).toMatchObject({ changePending: false });
      await admin.deleteLesson(id);
    });
  });
}
