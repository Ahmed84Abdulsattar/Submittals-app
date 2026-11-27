import { DomainError } from '@innovo/domain';

/** No such lesson (also: an id that is not an id at all). */
export class LessonNotFoundError extends DomainError {
  readonly code = 'LESSON_NOT_FOUND';

  constructor(readonly lessonId: string) {
    super(`Lesson "${lessonId}" was not found`);
    this.name = 'LessonNotFoundError';
  }
}
