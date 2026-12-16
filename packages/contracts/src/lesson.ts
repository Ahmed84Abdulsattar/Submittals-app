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
 * Lessons learned: one entry per lesson, company-wide (D46): no project in the path, the body or the answer.
 * Management review (ADR-0022): anyone but a viewer writes (`lessons:write`), an admin approves (`lessons:approve`).
 * DRAFT (author only) -> IN_REVIEW (author + reviewers) -> APPROVED (everyone; locked) or CHANGES_REQUESTED (with a
 * review note; the author edits and resubmits). An approved lesson changes only through a reviewed proposed change.
 * `author`, the review fields and the timestamps are set by the server.
 */

export const MAX_LESSON_TEXT = 4000;
export const MAX_LESSON_REVIEW_NOTE = 2000;
const LessonTextSchema = z.string().trim().min(1).max(MAX_LESSON_TEXT);
const LessonTitleSchema = ShortTextSchema.trim().min(1);
const PersonSchema = z.object({ id: IdSchema, name: z.string() });

export const LESSON_STATUSES = ['DRAFT', 'IN_REVIEW', 'CHANGES_REQUESTED', 'APPROVED'] as const;
export const LessonStatusSchema = z.enum(LESSON_STATUSES);
export const LessonChangeStatusSchema = z.enum(['IN_REVIEW', 'CHANGES_REQUESTED']);

/** Wording of each status, shared by the UI chips. */
export const LESSON_STATUS_LABELS: Readonly<Record<LessonStatus, string>> = {
  DRAFT: 'Draft',
  IN_REVIEW: 'Waiting for review',
  CHANGES_REQUESTED: 'Changes requested',
  APPROVED: 'Approved',
};

/** The text of a lesson: what a new lesson, an edit and a proposed change carry. */
const lessonText = {
  title: LessonTitleSchema,
  /** The day the lesson was learned. */
  date: IsoDateSchema,
  description: LessonTextSchema,
  recommendation: LessonTextSchema,
};

/** A proposed change to an approved lesson: the whole new text, kept beside the approved text until reviewed. */
export const LessonChangeSchema = z.object({
  ...lessonText,
  status: LessonChangeStatusSchema,
  proposedBy: PersonSchema,
  proposedAt: IsoDateTimeSchema,
  /** The reviewer's note when the change was returned, else null. */
  reviewNote: z.string().nullable(),
});

export const LessonSchema = z.object({
  id: IdSchema,
  ...lessonText,
  author: PersonSchema,
  status: LessonStatusSchema,
  /** The reviewer's note of the last return; set while CHANGES_REQUESTED, else null. */
  reviewNote: z.string().nullable(),
  /** When the lesson was last submitted for review. */
  submittedAt: IsoDateTimeSchema.nullable(),
  /** Who made the last review decision and when (on an approved lesson: who approved the text shown). */
  reviewedBy: PersonSchema.nullable(),
  reviewedAt: IsoDateTimeSchema.nullable(),
  /** True while a change to this approved lesson is pending (waiting or returned), whoever proposed it. */
  changePending: z.boolean(),
  /** The pending change itself: only for its proposer and reviewers, else null. */
  pendingChange: LessonChangeSchema.nullable(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});

/** POST /lessons: a new lesson starts as a DRAFT of the signed-in user. */
export const CreateLessonSchema = z.strictObject(lessonText);

/** PATCH /lessons/{lessonId} (author, DRAFT or CHANGES_REQUESTED only): only the fields sent change. */
export const UpdateLessonSchema = CreateLessonSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  'Send at least one field to change',
);

/** PUT /lessons/{lessonId}/change: propose (or revise your own) change to an approved lesson; the whole new text. */
export const ProposeLessonChangeSchema = CreateLessonSchema;

export const LESSON_REVIEW_DECISIONS = ['approve', 'return'] as const;

/** POST /lessons/{lessonId}/review (`lessons:approve`): decides what is waiting (the lesson, or its proposed change). */
export const ReviewLessonSchema = z
  .strictObject({
    decision: z.enum(LESSON_REVIEW_DECISIONS),
    /** Required for a return: tells the author what to change. */
    note: z.string().trim().max(MAX_LESSON_REVIEW_NOTE).optional(),
    /** `updatedAt` of the lesson the reviewer read: if it changed since, 409 LESSON_REVIEW_STATE and nothing is decided. */
    expectedUpdatedAt: IsoDateTimeSchema,
  })
  .refine((value) => value.decision === 'approve' || (value.note ?? '') !== '', {
    message: 'Write a note that tells the author what to change.',
    path: ['note'],
  });

export const LESSON_SORT_FIELDS = ['date', 'title', 'createdAt'] as const;

const lessonFilters = {
  /** Free text over title, description and recommendation (case-insensitive substring). */
  q: z.string().max(200).optional(),
  dateFrom: IsoDateSchema.optional(),
  dateTo: IsoDateSchema.optional(),
  /** `waiting`: only lessons (or proposed changes) waiting for review. Meant for reviewers. */
  review: z.enum(['waiting']).optional(),
  /** Default: `date` descending (newest first). */
  sort: z.object({ field: z.enum(LESSON_SORT_FIELDS), direction: SortDirectionSchema }).optional(),
  ...PageParamsSchema.shape,
};

const dateRangeOk = (value: { dateFrom?: string | undefined; dateTo?: string | undefined }) =>
  value.dateFrom === undefined || value.dateTo === undefined || value.dateFrom <= value.dateTo;
const DATE_RANGE_MESSAGE = 'dateFrom must not be after dateTo';

/** GET /lessons: the lessons the caller may see (approved ones, their own, and for reviewers the submitted ones). */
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

export type LessonStatus = z.infer<typeof LessonStatusSchema>;
export type LessonChangeStatus = z.infer<typeof LessonChangeStatusSchema>;
export type LessonChange = z.infer<typeof LessonChangeSchema>;
export type Lesson = z.infer<typeof LessonSchema>;
export type CreateLesson = z.infer<typeof CreateLessonSchema>;
export type UpdateLesson = z.infer<typeof UpdateLessonSchema>;
export type ProposeLessonChange = z.infer<typeof ProposeLessonChangeSchema>;
export type ReviewLesson = z.infer<typeof ReviewLessonSchema>;
export type LessonListQuery = z.infer<typeof LessonListQuerySchema>;
export type LessonPage = z.infer<typeof LessonPageSchema>;
