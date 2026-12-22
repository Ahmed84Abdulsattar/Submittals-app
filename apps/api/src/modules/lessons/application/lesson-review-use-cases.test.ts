import { describe, expect, it } from 'vitest';
import { NOW, admin, approved, author, lessonApp, other, submitted, text } from './lessons.fakes.fixture';

const newText = { ...text, title: 'Crane, revised', recommendation: 'Book early' };
const CONFLICT = { code: 'LESSON_REVIEW_STATE' };

describe('review of a lesson (ADR-0022)', () => {
  it('submit, return with a note, edit, resubmit, approve: then everyone reads it', async () => {
    const app = lessonApp();
    const id = await submitted(app);
    expect(await app.get.execute(id, admin)).toMatchObject({ status: 'IN_REVIEW', submittedAt: NOW });
    const returned = await app.decide(id, { decision: 'return', note: 'Name the crane' }, admin);
    expect(returned).toMatchObject({ status: 'CHANGES_REQUESTED', reviewNote: 'Name the crane', reviewedBy: { id: 'admin' } });
    await app.change.execute(id, { title: 'Tower crane 2' }, author);
    expect(await app.submit.execute(id, author)).toMatchObject({ status: 'IN_REVIEW', reviewNote: null });
    const done = await app.decide(id, { decision: 'approve' }, admin);
    expect(done).toMatchObject({ status: 'APPROVED', title: 'Tower crane 2', reviewedBy: { id: 'admin' }, reviewedAt: NOW });
    expect(await app.get.execute(id, other)).toEqual(done);
    expect(app.audit.entries.map((e) => [e.actorId, e.action])).toEqual([
      ['author', 'lesson.created'],
      ['author', 'lesson.submitted'],
      ['admin', 'lesson.returned'],
      ['author', 'lesson.updated'],
      ['author', 'lesson.submitted'],
      ['admin', 'lesson.approved'],
    ]);
    expect(app.audit.entries[2]?.after).toEqual({ status: 'CHANGES_REQUESTED', note: 'Name the crane' });
  });

  it('refuses a review by others than admins, a second decision and a return without a note', async () => {
    const app = lessonApp();
    const id = await submitted(app);
    await expect(app.decide(id, { decision: 'approve' }, author)).rejects.toMatchObject({ code: 'LESSON_NOT_YOURS' });
    await expect(app.decide(id, { decision: 'return' }, admin)).rejects.toMatchObject({ code: 'LESSON_REVIEW_NOTE_REQUIRED' });
    await app.decide(id, { decision: 'approve' }, admin);
    await expect(app.decide(id, { decision: 'approve' }, admin)).rejects.toMatchObject(CONFLICT);
  });

  it('two people at once: the one whose write finds another state gets the conflict, and nothing is audited', async () => {
    const app = lessonApp();
    const id = await submitted(app);
    app.lessons.meanwhile = () => app.lessons.touch(id, { status: 'CHANGES_REQUESTED', reviewNote: 'by another admin' });
    await expect(app.decide(id, { decision: 'approve' }, admin)).rejects.toMatchObject(CONFLICT);
    expect(await app.get.execute(id, author)).toMatchObject({ status: 'CHANGES_REQUESTED', reviewNote: 'by another admin' });
    expect(app.audit.entries.map((e) => e.action)).not.toContain('lesson.approved');
  });

  it('never approves text the reviewer has not read: returned and resubmitted while the page was open', async () => {
    const app = lessonApp();
    const id = await submitted(app);
    const { updatedAt: expectedUpdatedAt } = await app.get.execute(id, admin);
    await app.decide(id, { decision: 'return', note: 'n' }, admin);
    await app.change.execute(id, { title: 'Other text' }, author);
    await app.submit.execute(id, author);
    await expect(app.review.execute(id, { decision: 'approve', expectedUpdatedAt }, admin)).rejects.toMatchObject(CONFLICT);
    const seen = await app.get.execute(id, admin);
    await app.review.execute(id, { decision: 'approve', expectedUpdatedAt: seen.updatedAt }, admin);
  });
});

describe('proposed change to an approved lesson (ADR-0022)', () => {
  it('keeps the approved text until the change is approved, then replaces it; audited with old and new text', async () => {
    const app = lessonApp();
    const id = await approved(app);
    const proposed = await app.propose.execute(id, newText, other);
    expect(proposed).toMatchObject({ ...text, changePending: true });
    expect(proposed.pendingChange).toMatchObject({ ...newText, status: 'IN_REVIEW', proposedBy: { id: 'other' }, proposedAt: NOW });
    const done = await app.decide(id, { decision: 'approve' }, admin);
    expect(done).toMatchObject({ ...newText, status: 'APPROVED', changePending: false, pendingChange: null });
    expect(app.audit.entries.slice(-2)).toEqual([
      { actorId: 'other', action: 'lesson.change_proposed', entityType: 'lesson', entityId: id, projectId: null, before: text, after: newText },
      { actorId: 'admin', action: 'lesson.change_approved', entityType: 'lesson', entityId: id, projectId: null, before: text, after: newText },
    ]);
  });

  it('shows the proposed text to the proposer and admins only; everyone sees that a change is pending', async () => {
    const app = lessonApp();
    const id = await approved(app);
    await app.propose.execute(id, newText, other);
    expect((await app.get.execute(id, admin)).pendingChange?.title).toBe('Crane, revised');
    expect(await app.get.execute(id, author)).toMatchObject({ changePending: true, pendingChange: null });
    const listed = (await app.list.execute({}, author)).items[0];
    expect(listed).toMatchObject({ changePending: true, pendingChange: null });
    expect(listed).not.toHaveProperty('change');
  });

  it('returns a change with a note; the proposer revises it, nobody else may', async () => {
    const app = lessonApp();
    const id = await approved(app);
    await app.propose.execute(id, newText, other);
    const returned = await app.decide(id, { decision: 'return', note: 'Too short' }, admin);
    expect(returned).toMatchObject({ ...text, status: 'APPROVED', reviewNote: null });
    expect(returned.pendingChange).toMatchObject({ ...newText, status: 'CHANGES_REQUESTED', reviewNote: 'Too short', proposedBy: { id: 'other' } });
    await expect(app.propose.execute(id, newText, author)).rejects.toMatchObject(CONFLICT);
    const revised = await app.propose.execute(id, { ...newText, title: 'Longer' }, other);
    expect(revised.pendingChange).toMatchObject({ title: 'Longer', status: 'IN_REVIEW', reviewNote: null });
    expect(app.audit.entries.at(-2)).toMatchObject({ action: 'lesson.change_returned', after: { note: 'Too short' } });
  });

  it('is withdrawn by its proposer or an admin; the approved text stays', async () => {
    const app = lessonApp();
    const id = await approved(app);
    await app.propose.execute(id, newText, other);
    await expect(app.withdraw.execute(id, author)).rejects.toMatchObject({ code: 'LESSON_NOT_YOURS' });
    expect(await app.withdraw.execute(id, other)).toMatchObject({ ...text, changePending: false });
    expect(app.audit.entries.at(-1)).toMatchObject({ action: 'lesson.change_withdrawn', before: newText, after: null });
    await expect(app.withdraw.execute(id, other)).rejects.toMatchObject(CONFLICT);
  });

  it('a revision that lands while an admin approves is never published unseen', async () => {
    const app = lessonApp();
    const id = await approved(app);
    const { updatedAt: expectedUpdatedAt } = await app.propose.execute(id, newText, other);
    await app.propose.execute(id, { ...newText, title: 'Unseen' }, other);
    await expect(app.review.execute(id, { decision: 'approve', expectedUpdatedAt }, admin)).rejects.toMatchObject(CONFLICT);
    const change = { ...newText, title: 'Later', status: 'IN_REVIEW', proposedById: 'other', proposedAt: NOW, reviewNote: null } as const;
    app.lessons.meanwhile = () => app.lessons.touch(id, { change });
    await expect(app.decide(id, { decision: 'approve' }, admin)).rejects.toMatchObject(CONFLICT);
    expect(await app.get.execute(id, author)).toMatchObject(text);
  });
});
