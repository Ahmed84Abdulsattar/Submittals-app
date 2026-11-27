import {
  CreateLessonSchema,
  UpdateLessonSchema,
  lessonQueryFromParams,
  type Lesson,
  type LessonListQuery,
} from '@innovo/contracts';
import { http, HttpResponse } from 'msw/http';
import { requirePermission, userRef } from '../auth';
import { created, param, readBody, type HandlerContext } from '../context';
import { paginate } from '../model/filters';
import { MockProblem, fieldProblems, notFound } from '../problem';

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

const getLessons = (ctx: HandlerContext) =>
  http.get(base, ({ request }) =>
    ctx.respond(async () => {
      requirePermission(await ctx.caller(request), 'projects:read');
      const query = lessonQueryFromParams(new URL(request.url).searchParams);
      if (!query.success)
        throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(query.error));
      return HttpResponse.json(page(await ctx.db.lessons(), query.data));
    }),
  );

const getLesson = (ctx: HandlerContext) =>
  http.get(`${base}/:lessonId`, ({ request, params }) =>
    ctx.respond(async () => {
      requirePermission(await ctx.caller(request), 'projects:read');
      const lesson = (await ctx.db.lessons()).find((l) => l.id === param(params, 'lessonId'));
      if (lesson === undefined) throw notFound(`Lesson "${param(params, 'lessonId')}"`);
      return HttpResponse.json(lesson);
    }),
  );

const postLesson = (ctx: HandlerContext) =>
  http.post(base, ({ request }) =>
    ctx.respond(async () => {
      const user = await ctx.caller(request);
      requirePermission(user, 'lessons:write');
      const input = await readBody(request, CreateLessonSchema);
      const now = ctx.nowIso();
      const lesson: Lesson = {
        ...input,
        id: ctx.newId(),
        author: userRef(user),
        createdAt: now,
        updatedAt: now,
      };
      await ctx.db.saveLessons([...(await ctx.db.lessons()), lesson]);
      return created(lesson);
    }),
  );

const patchLesson = (ctx: HandlerContext) =>
  http.patch(`${base}/:lessonId`, ({ request, params }) =>
    ctx.respond(async () => {
      requirePermission(await ctx.caller(request), 'lessons:write');
      const update = await readBody(request, UpdateLessonSchema);
      const all = await ctx.db.lessons();
      const current = all.find((l) => l.id === param(params, 'lessonId'));
      if (current === undefined) throw notFound(`Lesson "${param(params, 'lessonId')}"`);
      const next: Lesson = { ...current, ...update, updatedAt: ctx.nowIso() };
      await ctx.db.saveLessons(all.map((l) => (l.id === next.id ? next : l)));
      return HttpResponse.json(next);
    }),
  );

const deleteLesson = (ctx: HandlerContext) =>
  http.delete(`${base}/:lessonId`, ({ request, params }) =>
    ctx.respond(async () => {
      requirePermission(await ctx.caller(request), 'lessons:write');
      const all = await ctx.db.lessons();
      const id = param(params, 'lessonId');
      if (!all.some((l) => l.id === id)) throw notFound(`Lesson "${id}"`);
      await ctx.db.saveLessons(all.filter((l) => l.id !== id));
      return new HttpResponse(null, { status: 204 });
    }),
  );

/** Lessons learned: every signed-in user with `projects:read` reads; admins write. */
export function lessonHandlers(ctx: HandlerContext) {
  return [getLessons(ctx), postLesson(ctx), getLesson(ctx), patchLesson(ctx), deleteLesson(ctx)];
}
