import {
  CreateLessonSchema,
  ProposeLessonChangeSchema,
  ReviewLessonSchema,
  UpdateLessonSchema,
  lessonQueryFromParams,
  type CreateLesson,
  type Lesson,
  type LessonListQuery,
} from '@innovo/contracts';
import { LessonReviewError, INITIAL_LESSON_STATUS } from '@innovo/domain';
import { http, HttpResponse } from 'msw/http';
import { requirePermission, userRef } from '../auth';
import { created, param, readBody, type HandlerContext } from '../context';
import { paginate } from '../model/filters';
import {
  actorOf,
  decided,
  lessonFor,
  lessonsFor,
  proposedChange,
  saveLesson,
  viewLesson,
  visibleLesson,
} from '../model/lessons';
import { MockProblem, fieldProblems } from '../problem';
import type { StoredUser } from '../stored';

type Filters = LessonListQuery;

function matches(row: Lesson, filters: Filters): boolean {
  const needle = filters.q?.trim().toLowerCase();
  const text = `${row.title}\n${row.description}\n${row.recommendation}`.toLowerCase();
  return (
    (!needle || text.includes(needle)) &&
    (filters.dateFrom === undefined || row.date >= filters.dateFrom) &&
    (filters.dateTo === undefined || row.date <= filters.dateTo)
  );
}

/** Newest lesson first unless a sort is given. */
function sortLessons(rows: readonly Lesson[], sort: Filters['sort']): Lesson[] {
  const field = sort?.field ?? 'date';
  const sign = (sort?.direction ?? 'desc') === 'desc' ? -1 : 1;
  return [...rows].sort(
    (a, b) => sign * a[field].localeCompare(b[field]) || a.id.localeCompare(b.id),
  );
}

function page(rows: readonly Lesson[], query: Filters) {
  const found = rows.filter((r) => matches(r, query));
  return paginate(sortLessons(found, query.sort), query.page, query.pageSize);
}

/** Company-wide (D46): no project in the path, no project scoping. */
const base = '*/api/lessons';

const one = `${base}/:lessonId`;

const getLessons = (ctx: HandlerContext) =>
  http.get(base, ({ request }) =>
    ctx.respond(async () => {
      const user = await ctx.caller(request);
      requirePermission(user, 'projects:read');
      const query = lessonQueryFromParams(new URL(request.url).searchParams);
      if (!query.success)
        throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(query.error));
      const visible = lessonsFor(await ctx.db.lessons(), actorOf(user), query.data.review);
      return HttpResponse.json(page(visible, query.data));
    }),
  );

const getLesson = (ctx: HandlerContext) =>
  http.get(one, ({ request, params }) =>
    ctx.respond(async () => {
      const user = await ctx.caller(request);
      requirePermission(user, 'projects:read');
      const lesson = await visibleLesson(ctx, param(params, 'lessonId'), actorOf(user));
      return HttpResponse.json(viewLesson(lesson, actorOf(user)));
    }),
  );

/** A new lesson: a draft of the caller. */
function draftOf(ctx: HandlerContext, input: CreateLesson, user: StoredUser): Lesson {
  const now = ctx.nowIso();
  return {
    ...input,
    id: ctx.newId(),
    author: userRef(user),
    status: INITIAL_LESSON_STATUS,
    reviewNote: null,
    submittedAt: null,
    reviewedBy: null,
    reviewedAt: null,
    changePending: false,
    pendingChange: null,
    createdAt: now,
    updatedAt: now,
  };
}

const postLesson = (ctx: HandlerContext) =>
  http.post(base, ({ request }) =>
    ctx.respond(async () => {
      const user = await ctx.caller(request);
      requirePermission(user, 'lessons:write');
      const lesson = draftOf(ctx, await readBody(request, CreateLessonSchema), user);
      await ctx.db.saveLessons([...(await ctx.db.lessons()), lesson]);
      return created(lesson);
    }),
  );

const patchLesson = (ctx: HandlerContext) =>
  http.patch(one, ({ request, params }) =>
    ctx.respond(async () => {
      const user = await ctx.caller(request);
      requirePermission(user, 'lessons:write');
      const update = await readBody(request, UpdateLessonSchema);
      const current = await lessonFor(ctx, param(params, 'lessonId'), 'edit', actorOf(user));
      return HttpResponse.json(await saveLesson(ctx, current, update));
    }),
  );

const deleteLesson = (ctx: HandlerContext) =>
  http.delete(one, ({ request, params }) =>
    ctx.respond(async () => {
      const user = await ctx.caller(request);
      requirePermission(user, 'lessons:write');
      const { id } = await lessonFor(ctx, param(params, 'lessonId'), 'delete', actorOf(user));
      await ctx.db.saveLessons((await ctx.db.lessons()).filter((l) => l.id !== id));
      return new HttpResponse(null, { status: 204 });
    }),
  );

const submitLesson = (ctx: HandlerContext) =>
  http.post(`${one}/submit`, ({ request, params }) =>
    ctx.respond(async () => {
      const user = await ctx.caller(request);
      requirePermission(user, 'lessons:write');
      const current = await lessonFor(ctx, param(params, 'lessonId'), 'submit', actorOf(user));
      const submitted = { status: 'IN_REVIEW', reviewNote: null, submittedAt: ctx.nowIso() } as const;
      return HttpResponse.json(await saveLesson(ctx, current, submitted));
    }),
  );

const postReview = (ctx: HandlerContext) =>
  http.post(`${one}/review`, ({ request, params }) =>
    ctx.respond(async () => {
      const user = await ctx.caller(request);
      requirePermission(user, 'lessons:approve');
      const input = await readBody(request, ReviewLessonSchema);
      const current = await lessonFor(ctx, param(params, 'lessonId'), 'review', actorOf(user));
      if (current.updatedAt !== input.expectedUpdatedAt)
        throw new LessonReviewError('This lesson has changed since you opened it. Read it again before you decide.');
      const next = await saveLesson(ctx, current, decided(current, input, user, ctx.nowIso()));
      return HttpResponse.json(viewLesson(next, actorOf(user)));
    }),
  );

const putChange = (ctx: HandlerContext) =>
  http.put(`${one}/change`, ({ request, params }) =>
    ctx.respond(async () => {
      const user = await ctx.caller(request);
      requirePermission(user, 'lessons:write');
      const text = await readBody(request, ProposeLessonChangeSchema);
      const current = await lessonFor(ctx, param(params, 'lessonId'), 'proposeChange', actorOf(user));
      const pendingChange = proposedChange(text, user, ctx.nowIso());
      return HttpResponse.json(await saveLesson(ctx, current, { changePending: true, pendingChange }));
    }),
  );

const deleteChange = (ctx: HandlerContext) =>
  http.delete(`${one}/change`, ({ request, params }) =>
    ctx.respond(async () => {
      const user = await ctx.caller(request);
      requirePermission(user, 'lessons:write');
      const current = await lessonFor(ctx, param(params, 'lessonId'), 'withdrawChange', actorOf(user));
      return HttpResponse.json(await saveLesson(ctx, current, { changePending: false, pendingChange: null }));
    }),
  );

/** Lessons learned with their management review (ADR-0022): anyone but a viewer writes, admins review. */
export function lessonHandlers(ctx: HandlerContext) {
  return [
    getLessons(ctx),
    postLesson(ctx),
    getLesson(ctx),
    patchLesson(ctx),
    deleteLesson(ctx),
    submitLesson(ctx),
    postReview(ctx),
    putChange(ctx),
    deleteChange(ctx),
  ];
}
