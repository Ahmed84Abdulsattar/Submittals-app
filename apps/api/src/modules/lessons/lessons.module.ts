import { Module } from '@nestjs/common';
import { DecideLesson, ProposeChange, SubmitLesson, WithdrawChange } from './application/lesson-review-use-cases';
import { AddLesson, ChangeLesson, DeleteLesson, GetLesson, ListLessons } from './application/lesson-use-cases';
import { LessonWriter } from './application/lesson-writer';
import { LESSON_AUDIT, LESSON_REPOSITORY, LESSON_UNIT_OF_WORK } from './application/ports';
import { LessonsProjectPurge } from './application/project-purge';
import { LessonsController } from './http/lessons.controller';
import { PrismaLessonAuditTrail, PrismaLessonUnitOfWork } from './infrastructure/prisma-lesson-audit';
import { PrismaLessonRepository } from './infrastructure/prisma-lesson.repository';
import { PrismaLessonsProjectPurge } from './infrastructure/prisma-project-purge';

/**
 * Bounded context `lessons` (docs/02 §3, product-owner decision D17). Owner: backend-engineer (be-reporting).
 * Lessons learned, company-wide (D46): title, date, description, recommendation, author; no project.
 * Management review (ADR-0022): anyone but a viewer writes (`lessons:write`), admins approve (`lessons:approve`);
 * everyone with `projects:read` reads the approved lessons. The rules are in packages/domain.
 */
@Module({
  controllers: [LessonsController],
  providers: [
    { provide: LESSON_REPOSITORY, useClass: PrismaLessonRepository },
    { provide: LESSON_AUDIT, useClass: PrismaLessonAuditTrail },
    { provide: LESSON_UNIT_OF_WORK, useClass: PrismaLessonUnitOfWork },
    { provide: LessonsProjectPurge, useClass: PrismaLessonsProjectPurge },
    LessonWriter,
    ListLessons,
    GetLesson,
    AddLesson,
    ChangeLesson,
    DeleteLesson,
    SubmitLesson,
    DecideLesson,
    ProposeChange,
    WithdrawChange,
  ],
  exports: [LessonsProjectPurge],
})
export class LessonsModule {}
