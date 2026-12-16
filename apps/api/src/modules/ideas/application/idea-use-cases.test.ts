import type { IdeaActor } from '@innovo/domain';
import { describe, expect, it } from 'vitest';
import { AddIdeaComment, DeleteIdeaComment, ListIdeaComments, VoteForIdea } from './idea-participation';
import { ChangeIdea, DeleteIdea, GetIdea, ListIdeas, PostIdea, ReviewIdea } from './idea-use-cases';
import { MemoryIdeaAudit, MemoryIdeaComments, MemoryIdeas, directly } from './memory.fixture';

const author: IdeaActor = { id: 'author', canWrite: true, canReview: false };
const other: IdeaActor = { id: 'other', canWrite: true, canReview: false };
const admin: IdeaActor = { id: 'admin', canWrite: true, canReview: true };
const viewer: IdeaActor = { id: 'viewer', canWrite: false, canReview: false };
const input = { title: 'Shared crane plan', description: 'One plan for all towers.', category: 'Planning' };

function setUp() {
  const ideas = new MemoryIdeas();
  const comments = new MemoryIdeaComments(ideas);
  const audit = new MemoryIdeaAudit();
  return {
    ideas,
    audit,
    list: new ListIdeas(ideas),
    get: new GetIdea(ideas),
    post: new PostIdea(ideas, audit, directly),
    change: new ChangeIdea(ideas, audit, directly),
    review: new ReviewIdea(ideas, audit, directly),
    remove: new DeleteIdea(ideas, audit, directly),
    vote: new VoteForIdea(ideas, directly),
    comments: new ListIdeaComments(ideas, comments),
    comment: new AddIdeaComment(ideas, comments, directly),
    uncomment: new DeleteIdeaComment(comments, audit, directly),
  };
}

describe('ideas: text and status (ADR-0021)', () => {
  it('posts an idea as NEW for the signed-in user, with the flags of whoever reads it', async () => {
    const { post, get } = setUp();
    const idea = await post.execute(input, author);
    expect(idea).toMatchObject({ ...input, status: 'NEW', statusNote: null, author: { id: 'author' }, voteCount: 0, commentCount: 0 });
    expect(idea).toMatchObject({ votedByMe: false, canEdit: true, canDelete: true });
    expect(await get.execute(idea.id, other)).toMatchObject({ canEdit: false, canDelete: false });
    expect(await get.execute(idea.id, admin)).toMatchObject({ canEdit: false, canDelete: true });
    await expect(get.execute('nope', viewer)).rejects.toMatchObject({ code: 'IDEA_NOT_FOUND' });
  });

  it('lets the author edit and delete while NEW, and locks the idea once its status is set', async () => {
    const { post, change, review, remove, get, ideas } = setUp();
    const { id } = await post.execute(input, author);
    await expect(change.execute(id, { title: 'x' }, admin)).rejects.toMatchObject({ code: 'IDEA_NOT_YOURS' });
    expect((await change.execute(id, { category: null }, author)).category).toBeNull();
    await review.execute(id, { status: 'ACCEPTED', note: ' Next quarter ' }, admin);
    expect(await get.execute(id, author)).toMatchObject({ status: 'ACCEPTED', statusNote: 'Next quarter', canEdit: false, canDelete: false });
    await expect(change.execute(id, { title: 'x' }, author)).rejects.toMatchObject({ code: 'IDEA_LOCKED' });
    await expect(remove.execute(id, author)).rejects.toMatchObject({ code: 'IDEA_LOCKED' });
    await expect(remove.execute(id, other)).rejects.toMatchObject({ code: 'IDEA_NOT_YOURS' });
    await remove.execute(id, admin);
    expect(ideas.ideas).toEqual([]);
  });

  it('lets only an admin set the status; a change without a note clears the old one', async () => {
    const { post, review } = setUp();
    const { id } = await post.execute(input, author);
    await expect(review.execute(id, { status: 'DONE' }, author)).rejects.toMatchObject({ code: 'IDEA_NOT_YOURS' });
    await review.execute(id, { status: 'UNDER_REVIEW', note: 'Looking into it' }, admin);
    expect(await review.execute(id, { status: 'DONE' }, admin)).toMatchObject({ status: 'DONE', statusNote: null });
  });

  it('audits create, edit (changed fields only), status and delete, and nothing for a refused or missing idea', async () => {
    const { post, change, review, remove, audit } = setUp();
    const { id } = await post.execute(input, author);
    await change.execute(id, { title: 'New' }, author);
    await review.execute(id, { status: 'REJECTED', note: 'Too costly' }, admin);
    await expect(change.execute(id, { title: 'x' }, author)).rejects.toThrow();
    await expect(remove.execute('nope', admin)).rejects.toMatchObject({ code: 'IDEA_NOT_FOUND' });
    await remove.execute(id, admin);
    const common = { entityType: 'idea', entityId: id };
    const rejected = { status: 'REJECTED', statusNote: 'Too costly' };
    expect(audit.entries).toEqual([
      { ...common, actorId: 'author', action: 'idea.created', before: null, after: input },
      { ...common, actorId: 'author', action: 'idea.updated', before: { title: input.title }, after: { title: 'New' } },
      { ...common, actorId: 'admin', action: 'idea.status_changed', before: { status: 'NEW', statusNote: null }, after: rejected },
      { ...common, actorId: 'admin', action: 'idea.deleted', before: { ...input, title: 'New', ...rejected, authorId: 'author' }, after: null },
    ]);
  });

  it('lists with the filters passed through and paging defaults', async () => {
    const { post, list, ideas } = setUp();
    await post.execute(input, author);
    await post.execute(input, other);
    const page = await list.execute({ q: 'crane', status: ['NEW'], page: 1 }, author);
    expect(page).toMatchObject({ page: 1, pageSize: 50, total: 2, totalPages: 1 });
    expect(page.items.map((i) => i.canEdit)).toEqual([true, false]);
    expect(ideas.lastQuery).toEqual({ q: 'crane', status: ['NEW'] });
  });
});

describe('ideas: votes and comments', () => {
  it('counts one vote per user, on and off, however often it is sent', async () => {
    const { post, vote } = setUp();
    const { id } = await post.execute(input, author);
    await vote.execute(id, true, other);
    expect(await vote.execute(id, true, other)).toMatchObject({ voteCount: 1, votedByMe: true });
    expect(await vote.execute(id, true, author)).toMatchObject({ voteCount: 2 });
    await vote.execute(id, false, other);
    expect(await vote.execute(id, false, other)).toMatchObject({ voteCount: 1, votedByMe: false });
    await expect(vote.execute('nope', true, other)).rejects.toMatchObject({ code: 'IDEA_NOT_FOUND' });
  });

  it('adds comments newest last and says who may delete each', async () => {
    const { post, comment, comments, get } = setUp();
    const { id } = await post.execute(input, author);
    await comment.execute(id, { text: 'First' }, other);
    await comment.execute(id, { text: 'Second' }, author);
    const { items } = await comments.execute(id, author);
    expect(items.map((c) => [c.text, c.canDelete])).toEqual([['First', false], ['Second', true]]);
    expect((await get.execute(id, viewer)).commentCount).toBe(2);
    await expect(comment.execute('nope', { text: 'x' }, other)).rejects.toMatchObject({ code: 'IDEA_NOT_FOUND' });
    await expect(comments.execute('nope', other)).rejects.toMatchObject({ code: 'IDEA_NOT_FOUND' });
  });

  it('lets the author of a comment or an admin delete it, audited with its text', async () => {
    const { post, comment, uncomment, audit } = setUp();
    const { id } = await post.execute(input, author);
    const first = await comment.execute(id, { text: 'First' }, other);
    const second = await comment.execute(id, { text: 'Second' }, other);
    await expect(uncomment.execute(id, first.id, author)).rejects.toMatchObject({ code: 'IDEA_NOT_YOURS' });
    await expect(uncomment.execute('another', first.id, other)).rejects.toMatchObject({ code: 'IDEA_COMMENT_NOT_FOUND' });
    await uncomment.execute(id, first.id, other);
    await uncomment.execute(id, second.id, admin);
    expect(audit.entries.slice(1)).toMatchObject([
      { actorId: 'other', action: 'idea.comment_deleted', entityId: first.id, before: { ideaId: id, text: 'First', authorId: 'other' }, after: null },
      { actorId: 'admin', action: 'idea.comment_deleted', entityId: second.id, before: { text: 'Second' }, after: null },
    ]);
  });
});
