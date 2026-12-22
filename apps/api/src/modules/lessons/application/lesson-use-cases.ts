import type {
  CreateLesson,
  Lesson,
  LessonListQuery,
  LessonPage,
  UpdateLesson,
} from '@innovo/contracts';
import type { LessonActor } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { pageOf, pageWindow } from '../../../platform/paging';
import { AUDIT_TRAIL, UNIT_OF_WORK, type AuditTrail, type UnitOfWork } from '../../../platform/persistence';
import { LessonNotFoundError } from '../domain/errors';
import { textOf, viewLesson } from './lesson-view';
import { LessonWriter, lessonAuditRecord } from './lesson-writer';
import { LESSON_REPOSITORY, type LessonRepository } from './ports';

/**
 * GET /lessons: the lessons the viewer may see, company-wide (D46, ADR-0022). Visibility, search, date range, sort
 * (newest first) and paging in the database.
 */
@Injectable()
export class ListLessons {
  constructor(@Inject(LESSON_REPOSITORY) private readonly lessons: LessonRepository) {}

  async execute(input: LessonListQuery, viewer: LessonActor): Promise<LessonPage> {
    const { page, pageSize, ...filters } = input;
    const window = pageWindow({ page, pageSize });
    const { items, total } = await this.lessons.list(filters, viewer, window);
    return pageOf(items.map((lesson) => viewLesson(lesson, viewer)), total, window);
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
    @Inject(AUDIT_TRAIL) private readonly audit: AuditTrail,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
  ) {}

  execute(input: CreateLesson, author: LessonActor): Promise<Lesson> {
    return this.unitOfWork.run(async () => {
      const lesson = await this.lessons.create(input, author.id);
      await this.audit.record(
        lessonAuditRecord({ actorId: author.id, action: 'lesson.created', lessonId: lesson.id, before: null, after: textOf(lesson) }),
      );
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
