import {
  CreateLessonSchema,
  LessonListQuerySchema,
  LessonPageSchema,
  LessonSchema,
  UpdateLessonSchema,
} from '../lesson';
import type { Endpoint } from './types';

/** Lessons learned are company-wide (D46): no project in the path. */
export const LESSONS_ENDPOINTS: readonly Endpoint[] = [
  {
    method: 'get',
    path: '/lessons',
    tag: 'Lessons',
    summary: 'Lessons learned (company-wide)',
    access: 'projects:read',
    query: LessonListQuerySchema,
    response: LessonPageSchema,
  },
  {
    method: 'post',
    path: '/lessons',
    tag: 'Lessons',
    summary: 'Add a lesson learned',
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
    summary: 'Change a lesson learned',
    access: 'lessons:write',
    body: UpdateLessonSchema,
    response: LessonSchema,
  },
  {
    method: 'delete',
    path: '/lessons/{lessonId}',
    tag: 'Lessons',
    summary: 'Delete a lesson learned',
    access: 'lessons:write',
    status: 204,
  },
];
