import {
  CreateLessonSchema,
  LessonListQuerySchema,
  LessonPageSchema,
  LessonSchema,
  ProposeLessonChangeSchema,
  ReviewLessonSchema,
  UpdateLessonSchema,
} from '../lesson';
import type { Endpoint } from './types';

/**
 * Lessons learned are company-wide (D46): no project in the path. Management review (ADR-0022): a lesson the caller may
 * not see answers 404; an action the lesson's state does not allow answers 409 CONFLICT (`LESSON_REVIEW_STATE`); an
 * action that belongs to the author or proposer answers 403 FORBIDDEN (`LESSON_NOT_YOURS`).
 */
export const LESSONS_ENDPOINTS: readonly Endpoint[] = [
  {
    method: 'get',
    path: '/lessons',
    tag: 'Lessons',
    summary: 'Lessons learned the caller may see (approved, their own, submitted ones for reviewers)',
    access: 'projects:read',
    query: LessonListQuerySchema,
    response: LessonPageSchema,
  },
  {
    method: 'post',
    path: '/lessons',
    tag: 'Lessons',
    summary: 'Write a lesson learned (starts as a draft of the caller)',
    access: 'lessons:write',
    body: CreateLessonSchema,
    response: LessonSchema,
    status: 201,
  },
  {
    method: 'get',
    path: '/lessons/{lessonId}',
    tag: 'Lessons',
    summary: 'One lesson learned',
    access: 'projects:read',
    response: LessonSchema,
  },
  {
    method: 'patch',
    path: '/lessons/{lessonId}',
    tag: 'Lessons',
    summary: 'Edit a draft or returned lesson (author only; approved lessons are locked)',
    access: 'lessons:write',
    body: UpdateLessonSchema,
    response: LessonSchema,
    problems: ['CONFLICT'],
  },
  {
    method: 'delete',
    path: '/lessons/{lessonId}',
    tag: 'Lessons',
    summary: 'Delete a lesson (an admin; or its author while it is a draft or returned)',
    access: 'lessons:write',
    status: 204,
    problems: ['CONFLICT'],
  },
  {
    method: 'post',
    path: '/lessons/{lessonId}/submit',
    tag: 'Lessons',
    summary: 'Submit a draft or returned lesson for review (author only)',
    access: 'lessons:write',
    response: LessonSchema,
    problems: ['CONFLICT'],
  },
  {
    method: 'post',
    path: '/lessons/{lessonId}/review',
    tag: 'Lessons',
    summary: 'Approve or return (with a note) what is waiting: the lesson or its proposed change',
    access: 'lessons:approve',
    body: ReviewLessonSchema,
    response: LessonSchema,
    problems: ['CONFLICT'],
  },
  {
    method: 'put',
    path: '/lessons/{lessonId}/change',
    tag: 'Lessons',
    summary: 'Propose a change to an approved lesson, or revise your own (goes back for review)',
    access: 'lessons:write',
    body: ProposeLessonChangeSchema,
    response: LessonSchema,
    problems: ['CONFLICT'],
  },
  {
    method: 'delete',
    path: '/lessons/{lessonId}/change',
    tag: 'Lessons',
    summary: 'Withdraw the proposed change of an approved lesson (proposer or reviewer)',
    access: 'lessons:write',
    response: LessonSchema,
    problems: ['CONFLICT'],
  },
];
