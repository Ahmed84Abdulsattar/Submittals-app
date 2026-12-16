import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  type CreateLesson,
  type Lesson,
  type LessonListQuery,
  type LessonPage,
  type UpdateLesson,
} from '@innovo/contracts';
import type { LessonActor } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { LessonNotFoundError } from '../domain/errors';
import { textOf, viewLesson } from './lesson-view';
import { LessonWriter } from './lesson-writer';
import {
  LESSON_AUDIT,
  LESSON_REPOSITORY,
  LESSON_UNIT_OF_WORK,
  type LessonAuditTrail,
  type LessonRepository,
  type LessonUnitOfWork,
} from './ports';

/**
 * GET /lessons: the lessons the viewer may see, company-wide (D46, ADR-0022). Visibility, search, date range, sort
 * (newest first) and paging in the database.
 */
@Injectable()
export class ListLessons {
  constructor(@Inject(LESSON_REPOSITORY) private readonly lessons: LessonRepository) {}

  async execute(input: LessonListQuery, viewer: LessonActor): Promise<LessonPage> {
    const { page: p, pageSize: s, ...filters } = input;
    const page = Math.max(1, p ?? 1);
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, s ?? DEFAULT_PAGE_SIZE));
    const window = { skip: (page - 1) * pageSize, take: pageSize };
    const { items, total } = await this.lessons.list(filters, viewer, window);
    const visible = items.map((lesson) => viewLesson(lesson, viewer));
    return { items: visible, page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
  }
}

/** GET /lessons/{lessonId}: 404 also for a lesson the viewer may not see. */
@Injectable()
export class GetLesson {
  constructor(@Inject(LESSON_REPOSITORY) private readonly lessons: LessonRepository) {}

  async execute(lessonId: string, viewer: LessonActor): Promise<Lesson> {
    const found = await this.lessons.find(lessonId, viewer);
    if (found === null) throw new LessonNotFoundError(lessonId);
    return viewLesson(found, viewer);
  }
}

/** POST /lessons: a draft of the signed-in user; no project (D46). Audited (`lesson.created`, L5). */
@Injectable()
export class AddLesson {
  constructor(
    @Inject(LESSON_REPOSITORY) private readonly lessons: LessonRepository,
    @Inject(LESSON_AUDIT) private readonly audit: LessonAuditTrail,
    @Inject(LESSON_UNIT_OF_WORK) private readonly unitOfWork: LessonUnitOfWork,
  ) {}

  execute(input: CreateLesson, author: LessonActor): Promise<Lesson> {
    return this.unitOfWork.run(async () => {
      const lesson = await this.lessons.create(input, author.id);
      await this.audit.record({
        actorId: author.id,
        action: 'lesson.created',
        lessonId: lesson.id,
        before: null,
        after: textOf(lesson),
      });
      return viewLesson(lesson, author);
    });
  }
}

/** PATCH /lessons/{lessonId}: the author edits a draft or a returned lesson. Audited with old and new text. */
@Injectable()
export class ChangeLesson {
  constructor(@Inject(LessonWriter) private readonly writer: LessonWriter) {}

  execute(lessonId: string, patch: UpdateLesson, actor: LessonActor): Promise<Lesson> {
    return this.writer.run({ lessonId, actor, action: 'edit' }, (lesson) => ({
      write: patch,
      audit: { action: 'lesson.updated', before: textOf(lesson, patch), after: { ...patch } },
    }));
  }
}

/** DELETE /lessons/{lessonId}: a reviewer, or the author until the lesson is approved. */
@Injectable()
export class DeleteLesson {
  constructor(@Inject(LessonWriter) private readonly writer: LessonWriter) {}

  execute(lessonId: string, actor: LessonActor): Promise<void> {
    return this.writer.remove(lessonId, actor);
  }
}
