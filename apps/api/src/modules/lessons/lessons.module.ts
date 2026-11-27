import { Module } from '@nestjs/common';
import { AddLesson, ChangeLesson, DeleteLesson, GetLesson, ListLessons } from './application/lesson-use-cases';
import { LESSON_AUDIT, LESSON_REPOSITORY, LESSON_UNIT_OF_WORK } from './application/ports';
import { LessonsProjectPurge } from './application/project-purge';
import { LessonsController } from './http/lessons.controller';
import { PrismaLessonAuditTrail, PrismaLessonUnitOfWork } from './infrastructure/prisma-lesson-audit';
import { PrismaLessonRepository } from './infrastructure/prisma-lesson.repository';
import { PrismaLessonsProjectPurge } from './infrastructure/prisma-project-purge';

/**
 * Bounded context `lessons` (docs/02 §3, product-owner decision D17). Owner: backend-engineer (be-reporting).
 * Lessons learned, company-wide (D46): title, date, description, recommendation, author; no project.
 * Admins add, edit and delete (`lessons:write`); every signed-in user with `projects:read` reads them all.
 */
@Module({
  controllers: [LessonsController],
  providers: [
    { provide: LESSON_REPOSITORY, useClass: PrismaLessonRepository },
    { provide: LESSON_AUDIT, useClass: PrismaLessonAuditTrail },
    { provide: LESSON_UNIT_OF_WORK, useClass: PrismaLessonUnitOfWork },
    { provide: LessonsProjectPurge, useClass: PrismaLessonsProjectPurge },
    ListLessons,
    GetLesson,
    AddLesson,
    ChangeLesson,
    DeleteLesson,
  ],
  exports: [LessonsProjectPurge],
})
export class LessonsModule {}
