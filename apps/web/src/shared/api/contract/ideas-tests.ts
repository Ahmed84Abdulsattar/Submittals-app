import { describe, expect, it } from 'vitest';
import { expectProblem, type Clients } from './helpers';

const WORD = 'Contract-idea';

/**
 * Ideas board (ADR-0021): company-wide. Every role reads; everyone except viewers posts, comments and votes; the author
 * edits and deletes while the idea is New; only admins set the status. Flags and counts come from the server.
 */
export function describeIdeas(clients: Clients): void {
  const { admin, tm, engineer, viewer } = clients;
  const input = { title: `${WORD} one`, description: 'Reuse approved samples.', category: 'Materials' };
  let ideaId = '';

  describe('ideas board', () => {
    it('lets everyone except viewers post; the idea starts New with the flags of its reader', async () => {
      const idea = await engineer.createIdea(input);
      ideaId = idea.id;
      expect(idea).toMatchObject({ ...input, status: 'NEW', statusNote: null, voteCount: 0, commentCount: 0, canEdit: true, canDelete: true });
      expect(await admin.getIdea(ideaId)).toMatchObject({ canEdit: false, canDelete: true });
      for (const client of [tm, viewer]) expect(await client.getIdea(ideaId)).toMatchObject({ canEdit: false, canDelete: false });
      await expectProblem(viewer.createIdea(input), 403, 'FORBIDDEN');
      await expectProblem(engineer.createIdea({ ...input, title: ' ' }), 400, 'VALIDATION_FAILED');
      await expectProblem(engineer.getIdea('nope'), 404, 'NOT_FOUND');
    });

    it('lets only the author edit a New idea', async () => {
      expect(await engineer.updateIdea(ideaId, { category: null })).toMatchObject({ title: input.title, category: null });
      for (const client of [admin, tm, viewer]) await expectProblem(client.updateIdea(ideaId, { title: 'x' }), 403, 'FORBIDDEN');
      await expectProblem(engineer.updateIdea(ideaId, {}), 400, 'VALIDATION_FAILED');
    });

    it('keeps one vote per user, both ways idempotent', async () => {
      await tm.setIdeaVote(ideaId, true);
      expect(await tm.setIdeaVote(ideaId, true)).toMatchObject({ voteCount: 1, votedByMe: true });
      expect(await engineer.setIdeaVote(ideaId, true)).toMatchObject({ voteCount: 2 });
      await tm.setIdeaVote(ideaId, false);
      expect(await tm.setIdeaVote(ideaId, false)).toMatchObject({ voteCount: 1, votedByMe: false });
      await expectProblem(viewer.setIdeaVote(ideaId, true), 403, 'FORBIDDEN');
      await expectProblem(tm.setIdeaVote('nope', true), 404, 'NOT_FOUND');
    });

    it('takes comments, newest last; the author or an admin deletes one', async () => {
      const first = await tm.addIdeaComment(ideaId, { text: ' First ' });
      const second = await engineer.addIdeaComment(ideaId, { text: 'Second' });
      const { items } = await engineer.listIdeaComments(ideaId);
      expect(items.map((c) => [c.text, c.canDelete])).toEqual([['First', false], ['Second', true]]);
      expect((await viewer.getIdea(ideaId)).commentCount).toBe(2);
      await expectProblem(viewer.addIdeaComment(ideaId, { text: 'x' }), 403, 'FORBIDDEN');
      await expectProblem(engineer.deleteIdeaComment(ideaId, first.id), 403, 'FORBIDDEN');
      await engineer.deleteIdeaComment(ideaId, second.id);
      await admin.deleteIdeaComment(ideaId, first.id);
      await expectProblem(admin.deleteIdeaComment(ideaId, first.id), 404, 'NOT_FOUND');
      expect((await viewer.listIdeaComments(ideaId)).items).toEqual([]);
    });

    it('lists most votes first, searches the title and filters by status', async () => {
      const other = await tm.createIdea({ title: `${WORD} two`, description: 'd' });
      const ids = async (query: Parameters<typeof viewer.listIdeas>[0]) =>
        (await viewer.listIdeas({ q: WORD.toLowerCase(), ...query })).items.map((i) => i.id);
      expect(await ids({})).toEqual([ideaId, other.id]);
      expect(await ids({ sort: { field: 'votes', direction: 'asc' } })).toEqual([other.id, ideaId]);
      expect(await ids({ pageSize: 1, page: 2 })).toEqual([other.id]);
      await admin.setIdeaStatus(other.id, { status: 'DONE' });
      expect(await ids({ status: ['DONE'] })).toEqual([other.id]);
      await expectProblem(tm.deleteIdea(other.id), 409, 'CONFLICT');
      await admin.deleteIdea(other.id);
    });

    it('lets only an admin set the status; the idea is then locked for its author', async () => {
      for (const client of [tm, engineer, viewer])
        await expectProblem(client.setIdeaStatus(ideaId, { status: 'ACCEPTED' }), 403, 'FORBIDDEN');
      expect(await admin.setIdeaStatus(ideaId, { status: 'ACCEPTED', note: ' Next quarter ' })).toMatchObject({
        status: 'ACCEPTED',
        statusNote: 'Next quarter',
      });
      expect(await engineer.getIdea(ideaId)).toMatchObject({ canEdit: false, canDelete: false });
      await expectProblem(engineer.updateIdea(ideaId, { title: 'x' }), 409, 'CONFLICT');
      await expectProblem(engineer.deleteIdea(ideaId), 409, 'CONFLICT');
      expect((await admin.setIdeaStatus(ideaId, { status: 'NEW' })).statusNote).toBeNull();
      await engineer.deleteIdea(ideaId);
      await expectProblem(admin.getIdea(ideaId), 404, 'NOT_FOUND');
    });
  });
}
