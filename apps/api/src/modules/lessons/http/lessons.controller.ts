import {
  CreateLessonSchema,
  ProposeLessonChangeSchema,
  ReviewLessonSchema,
  UpdateLessonSchema,
  lessonQueryFromParams,
  type CreateLesson,
  type Lesson,
  type LessonListQuery,
  type LessonPage,
  type ProposeLessonChange,
  type ReviewLesson,
  type UpdateLesson,
} from '@innovo/contracts';
import type { LessonActor } from '@innovo/domain';
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { Auth, RequirePermission, ZodBody, ZodQuery, callerOf, type RequestAuth } from '../../../common';
import { DecideLesson, ProposeChange, SubmitLesson, WithdrawChange } from '../application/lesson-review-use-cases';
import { AddLesson, ChangeLesson, DeleteLesson, GetLesson, ListLessons } from '../application/lesson-use-cases';

const actorOf = (auth: RequestAuth): LessonActor => {
  const { userId, permissions } = callerOf(auth);
  return { id: userId, canApprove: permissions.has('lessons:approve') };
};

/**
 * Lessons learned, company-wide (D46): no `:projectId`, so the guard applies no project scope. With management review
 * (ADR-0022) each answer depends on the caller: what they may see and do is decided by the use cases.
 */
@Controller('lessons')
export class LessonsController {
  constructor(
    @Inject(ListLessons) private readonly lessons: ListLessons,
    @Inject(GetLesson) private readonly one: GetLesson,
    @Inject(AddLesson) private readonly add: AddLesson,
    @Inject(ChangeLesson) private readonly edit: ChangeLesson,
    @Inject(DeleteLesson) private readonly remove: DeleteLesson,
    @Inject(SubmitLesson) private readonly submitLesson: SubmitLesson,
    @Inject(DecideLesson) private readonly decide: DecideLesson,
    @Inject(ProposeChange) private readonly proposeChange: ProposeChange,
    @Inject(WithdrawChange) private readonly withdrawChange: WithdrawChange,
  ) {}

  @Get()
  @RequirePermission('projects:read')
  list(
    @Auth() auth: RequestAuth,
    @Query(new ZodQuery<LessonListQuery>(lessonQueryFromParams)) query: LessonListQuery,
  ): Promise<LessonPage> {
    return this.lessons.execute(query, actorOf(auth));
  }

  @Post()
  @RequirePermission('lessons:write')
  post(@Auth() auth: RequestAuth, @Body(new ZodBody(CreateLessonSchema)) body: CreateLesson): Promise<Lesson> {
    return this.add.execute(body, actorOf(auth));
  }

  @Get(':lessonId')
  @RequirePermission('projects:read')
  get(@Auth() auth: RequestAuth, @Param('lessonId') lessonId: string): Promise<Lesson> {
    return this.one.execute(lessonId, actorOf(auth));
  }

  @Patch(':lessonId')
  @RequirePermission('lessons:write')
  patch(
    @Auth() auth: RequestAuth,
    @Param('lessonId') lessonId: string,
    @Body(new ZodBody(UpdateLessonSchema)) body: UpdateLesson,
  ): Promise<Lesson> {
    return this.edit.execute(lessonId, body, actorOf(auth));
  }

  @Delete(':lessonId')
  @HttpCode(204)
  @RequirePermission('lessons:write')
  async delete(@Auth() auth: RequestAuth, @Param('lessonId') lessonId: string): Promise<void> {
    await this.remove.execute(lessonId, actorOf(auth));
  }

  @Post(':lessonId/submit')
  @HttpCode(200)
  @RequirePermission('lessons:write')
  submit(@Auth() auth: RequestAuth, @Param('lessonId') lessonId: string): Promise<Lesson> {
    return this.submitLesson.execute(lessonId, actorOf(auth));
  }

  @Post(':lessonId/review')
  @HttpCode(200)
  @RequirePermission('lessons:approve')
  review(
    @Auth() auth: RequestAuth,
    @Param('lessonId') lessonId: string,
    @Body(new ZodBody(ReviewLessonSchema)) body: ReviewLesson,
  ): Promise<Lesson> {
    return this.decide.execute(lessonId, body, actorOf(auth));
  }

  @Put(':lessonId/change')
  @RequirePermission('lessons:write')
  propose(
    @Auth() auth: RequestAuth,
    @Param('lessonId') lessonId: string,
    @Body(new ZodBody(ProposeLessonChangeSchema)) body: ProposeLessonChange,
  ): Promise<Lesson> {
    return this.proposeChange.execute(lessonId, body, actorOf(auth));
  }

  @Delete(':lessonId/change')
  @RequirePermission('lessons:write')
  withdraw(@Auth() auth: RequestAuth, @Param('lessonId') lessonId: string): Promise<Lesson> {
    return this.withdrawChange.execute(lessonId, actorOf(auth));
  }
}
