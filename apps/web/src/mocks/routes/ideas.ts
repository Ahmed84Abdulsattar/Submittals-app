import {
  CreateIdeaCommentSchema,
  CreateIdeaSchema,
  SetIdeaStatusSchema,
  UpdateIdeaSchema,
  ideaQueryFromParams,
  type Idea,
  type IdeaListQuery,
  type Permission,
} from '@innovo/contracts';
import { INITIAL_IDEA_STATUS, assertCanDeleteIdeaComment, assertIdeaAction, ideaStatusNote, type IdeaActor } from '@innovo/domain';
import { http, HttpResponse } from 'msw/http';
import { requirePermission, userRef } from '../auth';
import { created, param, readBody, type HandlerContext, type RouteParams } from '../context';
import { paginate } from '../model/filters';
import { MockProblem, fieldProblems, notFound } from '../problem';
import { ideaActorOf, ideaCommentView, ideaStateOf, ideaView, type StoredIdea, type StoredIdeaComment } from '../stored-idea';

/** Company-wide (ADR-0021): no project in the path, no project scoping. */
const base = '*/api/ideas';
const one = `${base}/:ideaId`;

/** Newest first, then the id: the order of ideas with equal votes. */
const byNewest = (a: Idea, b: Idea): number => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id);

/** Most votes first unless a sort is given, like the API. */
function sortIdeas(rows: readonly Idea[], sort: IdeaListQuery['sort']): Idea[] {
  const sign = (sort?.direction ?? 'desc') === 'desc' ? -1 : 1;
  if (sort?.field === 'createdAt')
    return [...rows].sort((a, b) => sign * a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  return [...rows].sort((a, b) => sign * (a.voteCount - b.voteCount) || byNewest(a, b));
}

function matches(idea: StoredIdea, query: IdeaListQuery): boolean {
  const needle = query.q?.trim().toLowerCase();
  const inStatus = query.status === undefined || query.status.length === 0 || query.status.includes(idea.status);
  return inStatus && (!needle || idea.title.toLowerCase().includes(needle));
}

async function actorFor(ctx: HandlerContext, request: Request, permission: Permission) {
  const user = await ctx.caller(request);
  requirePermission(user, permission);
  return { user, actor: ideaActorOf(user) };
}

/** Every idea with the one the path names, or 404. */
async function ideaOf(ctx: HandlerContext, params: RouteParams): Promise<{ all: StoredIdea[]; idea: StoredIdea }> {
  const id = param(params, 'ideaId');
  const all = await ctx.db.ideas();
  const idea = all.find((i) => i.id === id);
  if (idea === undefined) throw notFound(`Idea "${id}"`);
  return { all, idea };
}

/** Stores the changed idea and answers it as this caller sees it. */
async function saved(ctx: HandlerContext, all: StoredIdea[], next: StoredIdea, actor: IdeaActor): Promise<Response> {
  await ctx.db.saveIdeas(all.map((i) => (i.id === next.id ? next : i)));
  return HttpResponse.json(ideaView(next, await ctx.db.ideaComments(), actor));
}

const getIdeas = (ctx: HandlerContext) =>
  http.get(base, ({ request }) =>
    ctx.respond(async () => {
      const { actor } = await actorFor(ctx, request, 'projects:read');
      const query = ideaQueryFromParams(new URL(request.url).searchParams);
      if (!query.success) throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(query.error));
      const comments = await ctx.db.ideaComments();
      const found = (await ctx.db.ideas()).filter((i) => matches(i, query.data)).map((i) => ideaView(i, comments, actor));
      return HttpResponse.json(paginate(sortIdeas(found, query.data.sort), query.data.page, query.data.pageSize));
    }),
  );

const getIdea = (ctx: HandlerContext) =>
  http.get(one, ({ request, params }) =>
    ctx.respond(async () => {
      const { actor } = await actorFor(ctx, request, 'projects:read');
      const { idea } = await ideaOf(ctx, params);
      return HttpResponse.json(ideaView(idea, await ctx.db.ideaComments(), actor));
    }),
  );

const postIdea = (ctx: HandlerContext) =>
  http.post(base, ({ request }) =>
    ctx.respond(async () => {
      const { user, actor } = await actorFor(ctx, request, 'ideas:write');
      const { title, description, category = null } = await readBody(request, CreateIdeaSchema);
      const now = ctx.nowIso();
      const idea: StoredIdea = {
        id: ctx.newId(),
        title,
        description,
        category,
        status: INITIAL_IDEA_STATUS,
        statusNote: null,
        author: userRef(user),
        voterIds: [],
        createdAt: now,
        updatedAt: now,
      };
      await ctx.db.saveIdeas([...(await ctx.db.ideas()), idea]);
      return created(ideaView(idea, [], actor));
    }),
  );

const patchIdea = (ctx: HandlerContext) =>
  http.patch(one, ({ request, params }) =>
    ctx.respond(async () => {
      const { actor } = await actorFor(ctx, request, 'ideas:write');
      const update = await readBody(request, UpdateIdeaSchema);
      const { all, idea } = await ideaOf(ctx, params);
      assertIdeaAction('edit', ideaStateOf(idea), actor);
      return saved(ctx, all, { ...idea, ...update, updatedAt: ctx.nowIso() }, actor);
    }),
  );

const putStatus = (ctx: HandlerContext) =>
  http.put(`${one}/status`, ({ request, params }) =>
    ctx.respond(async () => {
      const { actor } = await actorFor(ctx, request, 'ideas:review');
      const { status, note } = await readBody(request, SetIdeaStatusSchema);
      const { all, idea } = await ideaOf(ctx, params);
      assertIdeaAction('review', ideaStateOf(idea), actor);
      return saved(ctx, all, { ...idea, status, statusNote: ideaStatusNote(note), updatedAt: ctx.nowIso() }, actor);
    }),
  );

const deleteIdea = (ctx: HandlerContext) =>
  http.delete(one, ({ request, params }) =>
    ctx.respond(async () => {
      const { actor } = await actorFor(ctx, request, 'ideas:write');
      const { all, idea } = await ideaOf(ctx, params);
      assertIdeaAction('delete', ideaStateOf(idea), actor);
      await ctx.db.saveIdeas(all.filter((i) => i.id !== idea.id));
      await ctx.db.saveIdeaComments((await ctx.db.ideaComments()).filter((c) => c.ideaId !== idea.id));
      return new HttpResponse(null, { status: 204 });
    }),
  );

/** PUT and DELETE of my vote: both idempotent, the idea's `updatedAt` stays. */
const voteHandler = (ctx: HandlerContext, voted: boolean) =>
  http[voted ? 'put' : 'delete'](`${one}/vote`, ({ request, params }) =>
    ctx.respond(async () => {
      const { actor } = await actorFor(ctx, request, 'ideas:write');
      const { all, idea } = await ideaOf(ctx, params);
      const others = idea.voterIds.filter((id) => id !== actor.id);
      return saved(ctx, all, { ...idea, voterIds: voted ? [...others, actor.id] : others }, actor);
    }),
  );

const getComments = (ctx: HandlerContext) =>
  http.get(`${one}/comments`, ({ request, params }) =>
    ctx.respond(async () => {
      const { actor } = await actorFor(ctx, request, 'projects:read');
      const { idea } = await ideaOf(ctx, params);
      const items = (await ctx.db.ideaComments())
        .filter((c) => c.ideaId === idea.id)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map((c) => ideaCommentView(c, actor));
      return HttpResponse.json({ items });
    }),
  );

const postComment = (ctx: HandlerContext) =>
  http.post(`${one}/comments`, ({ request, params }) =>
    ctx.respond(async () => {
      const { user, actor } = await actorFor(ctx, request, 'ideas:write');
      const { text } = await readBody(request, CreateIdeaCommentSchema);
      const { idea } = await ideaOf(ctx, params);
      const comment: StoredIdeaComment = { id: ctx.newId(), ideaId: idea.id, text, author: userRef(user), createdAt: ctx.nowIso() };
      await ctx.db.saveIdeaComments([...(await ctx.db.ideaComments()), comment]);
      return created(ideaCommentView(comment, actor));
    }),
  );

const deleteComment = (ctx: HandlerContext) =>
  http.delete(`${one}/comments/:commentId`, ({ request, params }) =>
    ctx.respond(async () => {
      const { actor } = await actorFor(ctx, request, 'ideas:write');
      const id = param(params, 'commentId');
      const all = await ctx.db.ideaComments();
      const comment = all.find((c) => c.id === id && c.ideaId === param(params, 'ideaId'));
      if (comment === undefined) throw notFound(`Comment "${id}"`);
      assertCanDeleteIdeaComment(comment.author.id, actor);
      await ctx.db.saveIdeaComments(all.filter((c) => c.id !== id));
      return new HttpResponse(null, { status: 204 });
    }),
  );

/** The Ideas board: every signed-in user reads, everyone except viewers writes, admins set the status. */
export function ideaHandlers(ctx: HandlerContext) {
  return [
    getIdeas(ctx),
    postIdea(ctx),
    getIdea(ctx),
    patchIdea(ctx),
    deleteIdea(ctx),
    putStatus(ctx),
    voteHandler(ctx, true),
    voteHandler(ctx, false),
    getComments(ctx),
    postComment(ctx),
    deleteComment(ctx),
  ];
}
