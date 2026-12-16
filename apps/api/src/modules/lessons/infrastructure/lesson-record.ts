import type { CreateLesson, LessonChange } from '@innovo/contracts';
import type { LessonActor } from '@innovo/domain';
import type { Prisma } from '../../../database';
import type { LessonChangeWrite, LessonQuery, LessonWrite, StoredLesson } from '../application/ports';

/** Mapping between the `lessons` table and the module's types, and the list's WHERE clause (pure, unit tested). */

const PERSON = { select: { id: true, name: true } } as const;
export const WITH_PEOPLE = {
  author: PERSON,
  reviewer: PERSON,
  changeProposer: PERSON,
} satisfies Prisma.LessonInclude;
export type LessonRecord = Prisma.LessonGetPayload<{ include: typeof WITH_PEOPLE }>;

const toDate = (day: string): Date => new Date(`${day}T00:00:00Z`);
const toDay = (date: Date): string => date.toISOString().slice(0, 10);
const person = (p: { id: string; name: string }) => ({ id: p.id, name: p.name });

/** The proposed change; null when there is none (the change_* columns are set together, CHECK in the migration). */
function toChange(r: LessonRecord): LessonChange | null {
  const { changeStatus: status, changeTitle: title, changeDate: date, changeAt: at, changeProposer: by } = r;
  const { changeDescription: description, changeRecommendation: recommendation } = r;
  if (status === null || title === null || date === null || description === null) return null;
  if (recommendation === null || at === null || by === null) return null;
  const text = { title, date: toDay(date), description, recommendation };
  return { ...text, status, proposedBy: person(by), proposedAt: at.toISOString(), reviewNote: r.changeNote };
}

export const toStoredLesson = (r: LessonRecord): StoredLesson => ({
  id: r.id,
  title: r.title,
  date: toDay(r.date),
  description: r.description,
  recommendation: r.recommendation,
  author: person(r.author),
  status: r.status,
  reviewNote: r.reviewNote,
  submittedAt: r.submittedAt?.toISOString() ?? null,
  reviewedBy: r.reviewer === null ? null : person(r.reviewer),
  reviewedAt: r.reviewedAt?.toISOString() ?? null,
  change: toChange(r),
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});

export const textData = (input: CreateLesson) => ({ ...input, date: toDate(input.date) });

const NO_CHANGE = {
  changeTitle: null,
  changeDate: null,
  changeDescription: null,
  changeRecommendation: null,
  changeStatus: null,
  changeById: null,
  changeAt: null,
  changeNote: null,
} satisfies Prisma.LessonUncheckedUpdateManyInput;

function changeData(change: LessonChangeWrite | null) {
  if (change === null) return NO_CHANGE;
  return {
    changeTitle: change.title,
    changeDate: toDate(change.date),
    changeDescription: change.description,
    changeRecommendation: change.recommendation,
    changeStatus: change.status,
    changeById: change.proposedById,
    changeAt: new Date(change.proposedAt),
    changeNote: change.reviewNote,
  };
}

export function writeData(write: LessonWrite): Prisma.LessonUncheckedUpdateManyInput {
  const { date, submittedAt, reviewedAt, change, ...plain } = write;
  return {
    ...plain,
    ...(date === undefined ? {} : { date: toDate(date) }),
    ...(submittedAt === undefined ? {} : { submittedAt: new Date(submittedAt) }),
    ...(reviewedAt === undefined ? {} : { reviewedAt: new Date(reviewedAt) }),
    ...(change === undefined ? {} : changeData(change)),
  };
}

/** The lesson exactly as it was read: any action since moved `updatedAt` (and usually a status). */
export const unchangedSince = (read: StoredLesson): Prisma.LessonWhereInput => ({
  id: read.id,
  status: read.status,
  changeStatus: read.change?.status ?? null,
  updatedAt: new Date(read.updatedAt),
});

/** `canSeeLesson` (packages/domain) as a WHERE clause; a unit test compares the two over every state. */
export const visibleTo = (viewer: LessonActor): Prisma.LessonWhereInput => ({
  OR: [{ authorId: viewer.id }, { status: viewer.canApprove ? { not: 'DRAFT' } : 'APPROVED' }],
});

/** `isWaitingForReview`; for others than reviewers only their own proposals (a proposal's state is not public). */
const waitingFor = (viewer: LessonActor): Prisma.LessonWhereInput => ({
  OR: [
    { status: 'IN_REVIEW' },
    { changeStatus: 'IN_REVIEW', ...(viewer.canApprove ? {} : { changeById: viewer.id }) },
  ],
});

/** Company-wide (D46): the hidden project link of older lessons is never a filter. */
export function filterOf(q: LessonQuery, viewer: LessonActor): Prisma.LessonWhereInput {
  const text = q.q?.trim();
  const range = {
    ...(q.dateFrom === undefined ? {} : { gte: toDate(q.dateFrom) }),
    ...(q.dateTo === undefined ? {} : { lte: toDate(q.dateTo) }),
  };
  return {
    AND: [visibleTo(viewer), ...(q.review === 'waiting' ? [waitingFor(viewer)] : [])],
    ...(Object.keys(range).length === 0 ? {} : { date: range }),
    ...(text ? { searchText: { contains: text, mode: 'insensitive' } } : {}),
  };
}
