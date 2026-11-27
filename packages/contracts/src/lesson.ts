import { z } from 'zod';
import {
  IdSchema,
  IsoDateSchema,
  IsoDateTimeSchema,
  PageParamsSchema,
  ShortTextSchema,
  SortDirectionSchema,
  pageOf,
} from './common';
import { queryFromParams, queryToParams, type QueryShape } from './query-string';

/**
 * Lessons learned: one entry per lesson, company-wide (D46): no project in the path, the body or the answer. Only admins
 * write (`lessons:write`); every signed-in user with `projects:read` reads. `author` and the timestamps are set by the server.
 */

export const MAX_LESSON_TEXT = 4000;
const LessonTextSchema = z.string().trim().min(1).max(MAX_LESSON_TEXT);
const LessonTitleSchema = ShortTextSchema.trim().min(1);

export const LessonSchema = z.object({
  id: IdSchema,
  title: LessonTitleSchema,
  /** The day the lesson was learned. */
  date: IsoDateSchema,
  description: LessonTextSchema,
  recommendation: LessonTextSchema,
  author: z.object({ id: IdSchema, name: z.string() }),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});

/** POST /lessons (admin). */
export const CreateLessonSchema = z.strictObject({
  title: LessonTitleSchema,
  date: IsoDateSchema,
  description: LessonTextSchema,
  recommendation: LessonTextSchema,
});

/** PATCH /lessons/{lessonId} (admin): only the fields sent change. */
export const UpdateLessonSchema = CreateLessonSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  'Send at least one field to change',
);

export const LESSON_SORT_FIELDS = ['date', 'title', 'createdAt'] as const;

const lessonFilters = {
  /** Free text over title, description and recommendation (case-insensitive substring). */
  q: z.string().max(200).optional(),
  dateFrom: IsoDateSchema.optional(),
  dateTo: IsoDateSchema.optional(),
  /** Default: `date` descending (newest first). */
  sort: z.object({ field: z.enum(LESSON_SORT_FIELDS), direction: SortDirectionSchema }).optional(),
  ...PageParamsSchema.shape,
};

const dateRangeOk = (value: { dateFrom?: string | undefined; dateTo?: string | undefined }) =>
  value.dateFrom === undefined || value.dateTo === undefined || value.dateFrom <= value.dateTo;
const DATE_RANGE_MESSAGE = 'dateFrom must not be after dateTo';

/** GET /lessons: every lesson learned, company-wide (D46). */
export const LessonListQuerySchema = z
  .strictObject(lessonFilters)
  .refine(dateRangeOk, { message: DATE_RANGE_MESSAGE, path: ['dateFrom'] });

export const LessonPageSchema = pageOf(LessonSchema);

export const LESSON_QUERY_SHAPE: QueryShape = {
  listKeys: [],
  numberKeys: ['page', 'pageSize'],
  sortKey: 'sort',
};

export function lessonQueryToParams(query: LessonListQuery): URLSearchParams {
  return queryToParams(query, LESSON_QUERY_SHAPE);
}

export function lessonQueryFromParams(params: URLSearchParams) {
  return queryFromParams(params, LESSON_QUERY_SHAPE, LessonListQuerySchema);
}

export type Lesson = z.infer<typeof LessonSchema>;
export type CreateLesson = z.infer<typeof CreateLessonSchema>;
export type UpdateLesson = z.infer<typeof UpdateLessonSchema>;
export type LessonListQuery = z.infer<typeof LessonListQuerySchema>;
export type LessonPage = z.infer<typeof LessonPageSchema>;
