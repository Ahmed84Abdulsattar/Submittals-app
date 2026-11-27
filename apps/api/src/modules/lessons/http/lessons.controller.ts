import {
  CreateLessonSchema,
  UpdateLessonSchema,
  lessonQueryFromParams,
  type CreateLesson,
  type Lesson,
  type LessonListQuery,
  type LessonPage,
  type UpdateLesson,
} from '@innovo/contracts';
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Query } from '@nestjs/common';
import { Auth, RequirePermission, ZodBody, ZodQuery, type RequestAuth } from '../../../common';
import { AddLesson, ChangeLesson, DeleteLesson, GetLesson, ListLessons } from '../application/lesson-use-cases';

/**
 * Lessons learned, company-wide (D46): no `:projectId`, so the guard applies no project scope. Admins write
 * (`lessons:write`); every signed-in user with `projects:read` reads every lesson.
 */
@Controller('lessons')
export class LessonsController {
  constructor(
    @Inject(ListLessons) private readonly lessons: ListLessons,
    @Inject(GetLesson) private readonly one: GetLesson,
    @Inject(AddLesson) private readonly add: AddLesson,
    @Inject(ChangeLesson) private readonly change: ChangeLesson,
    @Inject(DeleteLesson) private readonly remove: DeleteLesson,
  ) {}

  @Get()
  @RequirePermission('projects:read')
  list(@Query(new ZodQuery<LessonListQuery>(lessonQueryFromParams)) query: LessonListQuery): Promise<LessonPage> {
    return this.lessons.execute(query);
  }

  @Post()
  @RequirePermission('lessons:write')
  post(@Auth() auth: RequestAuth, @Body(new ZodBody(CreateLessonSchema)) body: CreateLesson): Promise<Lesson> {
    return this.add.execute(body, auth.user.id);
  }

  @Get(':lessonId')
  @RequirePermission('projects:read')
  get(@Param('lessonId') lessonId: string): Promise<Lesson> {
    return this.one.execute(lessonId);
  }

  @Patch(':lessonId')
  @RequirePermission('lessons:write')
  patch(
    @Auth() auth: RequestAuth,
    @Param('lessonId') lessonId: string,
    @Body(new ZodBody(UpdateLessonSchema)) body: UpdateLesson,
  ): Promise<Lesson> {
    return this.change.execute(lessonId, body, auth.user.id);
  }

  @Delete(':lessonId')
  @HttpCode(204)
  @RequirePermission('lessons:write')
  async delete(@Auth() auth: RequestAuth, @Param('lessonId') lessonId: string): Promise<void> {
    await this.remove.execute(lessonId, auth.user.id);
  }
}
