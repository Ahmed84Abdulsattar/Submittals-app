import {
  CreateSubcontractorMergeSchema,
  UndoSubcontractorMergeSchema,
  type CreateSubcontractorMerge,
  type SubcontractorMerge,
  type SubcontractorMergeList,
  type UndoSubcontractorMerge,
} from '@innovo/contracts';
import { Body, Controller, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { Auth, RequirePermission, ZodBody, type RequestAuth } from '../../../common';
import { ListSubcontractorMerges, MergeSubcontractors, UndoMerge } from '../application/merge-use-cases';

/** Subcontractor names merged by hand (ADR-0015 A2): company-wide, admins only. */
@Controller('subcontractor-merges')
export class SubcontractorMergesController {
  constructor(
    @Inject(ListSubcontractorMerges) private readonly merges: ListSubcontractorMerges,
    @Inject(MergeSubcontractors) private readonly merge: MergeSubcontractors,
    @Inject(UndoMerge) private readonly undoMerge: UndoMerge,
  ) {}

  @Get()
  @RequirePermission('subcontractors:merge')
  list(): Promise<SubcontractorMergeList> {
    return this.merges.execute();
  }

  @Post()
  @RequirePermission('subcontractors:merge')
  create(
    @Auth() auth: RequestAuth,
    @Body(new ZodBody(CreateSubcontractorMergeSchema)) body: CreateSubcontractorMerge,
  ): Promise<SubcontractorMerge> {
    return this.merge.execute(body, auth.user.id);
  }

  @Post(':mergeId/undo')
  @HttpCode(204)
  @RequirePermission('subcontractors:merge')
  undo(
    @Auth() auth: RequestAuth,
    @Param('mergeId') mergeId: string,
    @Body(new ZodBody(UndoSubcontractorMergeSchema)) body: UndoSubcontractorMerge,
  ): Promise<void> {
    return this.undoMerge.execute(mergeId, body, auth.user.id);
  }
}
