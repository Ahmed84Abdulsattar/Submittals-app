import type { Lesson, LessonPage, Permission } from '@innovo/contracts';
import { renderScreen } from '@/shared/filters/test-utils';
import { LessonsPage } from './lessons-page';

/** An approved lesson of the signed-in test user (`u1`). */
export const lesson: Lesson = {
  id: 'l1',
  title: 'Order glazing early',
  date: '2026-09-14',
  description: 'Glazing arrived six weeks late.',
  recommendation: 'Release the order with the shop drawings.',
  author: { id: 'u1', name: 'Sara Admin' },
  status: 'APPROVED',
  reviewNote: null,
  submittedAt: '2026-09-15T08:00:00.000Z',
  reviewedBy: { id: 'u9', name: 'Amira Admin' },
  reviewedAt: '2026-09-16T08:00:00.000Z',
  changePending: false,
  pendingChange: null,
  createdAt: '2026-09-15T08:00:00.000Z',
  updatedAt: '2026-09-16T08:00:00.000Z',
};
export const older: Lesson = { ...lesson, id: 'l2', title: 'Check crane reach', date: '2026-05-02' };
const notReviewed = { reviewedBy: null, reviewedAt: null } as const;
export const draft: Lesson = { ...lesson, ...notReviewed, status: 'DRAFT', submittedAt: null };
export const waiting: Lesson = { ...lesson, ...notReviewed, status: 'IN_REVIEW' };
export const returned: Lesson = { ...lesson, status: 'CHANGES_REQUESTED', reviewNote: 'Say which facade.' };

export const lessonPage = (items: Lesson[]): LessonPage => ({
  items,
  page: 1,
  pageSize: 12,
  total: items.length,
  totalPages: 1,
});

export const READER: readonly Permission[] = ['kpis:read'];
export const WRITER: readonly Permission[] = ['kpis:read', 'lessons:write'];
export const ADMIN: readonly Permission[] = ['kpis:read', 'lessons:write', 'lessons:approve'];

export function renderPage(overrides: Parameters<typeof renderScreen>[1] = {}, permissions = READER) {
  return renderScreen(
    <LessonsPage />,
    { listLessons: () => Promise.resolve(lessonPage([lesson, older])), ...overrides },
    permissions,
  );
}
