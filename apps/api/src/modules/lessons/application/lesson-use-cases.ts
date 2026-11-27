import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  type CreateLesson,
  type Lesson,
  type LessonPage,
  type UpdateLesson,
} from '@innovo/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { LessonNotFoundError } from '../domain/errors';
import {
  LESSON_AUDIT,
  LESSON_REPOSITORY,
  LESSON_UNIT_OF_WORK,
  type LessonAuditFields,
  type LessonAuditTrail,
  type LessonQuery,
  type LessonRepository,
  type LessonUnitOfWork,
} from './ports';

const TEXT_FIELDS = ['title', 'date', 'description', 'recommendation'] as const;

/** The audited text of a lesson: every field, or only the ones a patch names. */
function auditFields(lesson: Lesson, only?: UpdateLesson): LessonAuditFields {
  const keys = TEXT_FIELDS.filter((key) => only === undefined || only[key] !== undefined);
  return Object.fromEntries(keys.map((key) => [key, lesson[key]]));
}

export interface ListLessonsInput extends LessonQuery {
  readonly page?: number | undefined;
  readonly pageSize?: number | undefined;
}

/** GET /lessons: every lesson, company-wide (D46); search, date range, sort (newest first) and paging in the database. */
@Injectable()
export class ListLessons {
  constructor(@Inject(LESSON_REPOSITORY) private readonly lessons: LessonRepository) {}

  async execute(input: ListLessonsInput): Promise<LessonPage> {
    const { page: p, pageSize: s, ...filters } = input;
    const page = Math.max(1, p ?? 1);
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, s ?? DEFAULT_PAGE_SIZE));
    const { items, total } = await this.lessons.list(filters, { skip: (page - 1) * pageSize, take: pageSize });
    return { items: [...items], page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
  }
}

/** GET /lessons/{lessonId}. */
@Injectable()
export class GetLesson {
  constructor(@Inject(LESSON_REPOSITORY) private readonly lessons: LessonRepository) {}

  async execute(lessonId: string): Promise<Lesson> {
    const found = await this.lessons.find(lessonId);
    if (found === null) throw new LessonNotFoundError(lessonId);
    return found;
  }
}

/** POST /lessons (admin): the author is the signed-in user; no project (D46). Audited (`lesson.created`, L5). */
@Injectable()
export class AddLesson {
  constructor(
    @Inject(LESSON_REPOSITORY) private readonly lessons: LessonRepository,
    @Inject(LESSON_AUDIT) private readonly audit: LessonAuditTrail,
    @Inject(LESSON_UNIT_OF_WORK) private readonly unitOfWork: LessonUnitOfWork,
  ) {}

  execute(input: CreateLesson, authorId: string): Promise<Lesson> {
    return this.unitOfWork.run(async () => {
      const lesson = await this.lessons.create(input, authorId);
      await this.audit.record({ actorId: authorId, action: 'lesson.created', lessonId: lesson.id, before: null, after: auditFields(lesson) });
      return lesson;
    });
  }
}

/** PATCH /lessons/{lessonId} (admin): only the fields sent change; the author stays. Audited with old and new text. */
@Injectable()
export class ChangeLesson {
  constructor(
    @Inject(LESSON_REPOSITORY) private readonly lessons: LessonRepository,
    @Inject(LESSON_AUDIT) private readonly audit: LessonAuditTrail,
    @Inject(LESSON_UNIT_OF_WORK) private readonly unitOfWork: LessonUnitOfWork,
  ) {}

  execute(lessonId: string, patch: UpdateLesson, actorId: string): Promise<Lesson> {
    return this.unitOfWork.run(async () => {
      const before = await this.lessons.find(lessonId);
      const updated = before === null ? null : await this.lessons.update(lessonId, patch);
      if (before === null || updated === null) throw new LessonNotFoundError(lessonId);
      await this.audit.record({
        actorId,
        action: 'lesson.updated',
        lessonId,
        before: auditFields(before, patch),
        after: auditFields(updated, patch),
      });
      return updated;
    });
  }
}

/** DELETE /lessons/{lessonId} (admin). Audited with the whole text, so a deleted lesson can be rebuilt. */
@Injectable()
export class DeleteLesson {
  constructor(
    @Inject(LESSON_REPOSITORY) private readonly lessons: LessonRepository,
    @Inject(LESSON_AUDIT) private readonly audit: LessonAuditTrail,
    @Inject(LESSON_UNIT_OF_WORK) private readonly unitOfWork: LessonUnitOfWork,
  ) {}

  execute(lessonId: string, actorId: string): Promise<void> {
    return this.unitOfWork.run(async () => {
      const before = await this.lessons.find(lessonId);
      if (before === null || !(await this.lessons.remove(lessonId))) throw new LessonNotFoundError(lessonId);
      await this.audit.record({ actorId, action: 'lesson.deleted', lessonId, before: auditFields(before), after: null });
    });
  }
}
