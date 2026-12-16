import {
  CloseBaselineSchema,
  CloseMonthSchema,
  RecloseSnapshotSchema,
  snapshotQueryFromParams,
  snapshotRowQueryFromParams,
  type BaselineResult,
  type CloseBaseline as CloseBaselineBody,
  type CloseMonth as CloseMonthBody,
  type LogTypeQuery,
  type MonthEndSnapshot,
  type MonthStatusList,
  type RecloseSnapshot,
  type SnapshotQuery,
  type SnapshotRowPage,
  type SnapshotRowQuery,
  type SnapshotVersionList,
} from '@innovo/contracts';
import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { Auth, ProblemException, RequirePermission, ZodBody, ZodQuery, type RequestAuth } from '../../../common';
import { CloseBaseline } from '../application/close-baseline';
import { CloseMonth, RecloseMonth } from '../application/close-month';
import { ListMonths } from '../application/list-months';
import { GetSnapshot, ListSnapshotRows, ListSnapshotVersions } from '../application/read-snapshots';
import { logTypeQuery, monthPipe } from './params';

const P = 'projects/:projectId';

const readOnly = (): never => {
  throw new ProblemException('METHOD_NOT_ALLOWED', 'Closed months are read-only.');
};

/** Month states, closed-month reads and the admin close / re-close of one project (ADR-0010). */
@Controller()
export class SnapshotsController {
  constructor(
    @Inject(ListMonths) private readonly months: ListMonths,
    @Inject(GetSnapshot) private readonly snapshot: GetSnapshot,
    @Inject(ListSnapshotVersions) private readonly versions: ListSnapshotVersions,
    @Inject(ListSnapshotRows) private readonly rows: ListSnapshotRows,
    @Inject(CloseBaseline) private readonly closeBaseline: CloseBaseline,
    @Inject(CloseMonth) private readonly closeMonth: CloseMonth,
    @Inject(RecloseMonth) private readonly recloseMonth: RecloseMonth,
  ) {}

  @Get(`${P}/months`)
  @RequirePermission('snapshot:read')
  listMonths(@Param('projectId') projectId: string, @Query(logTypeQuery) query: LogTypeQuery): Promise<MonthStatusList> {
    return this.months.execute(projectId, query.logType);
  }

  @Post(`${P}/months/baseline`)
  @RequirePermission('snapshot:close')
  baseline(
    @Auth() auth: RequestAuth,
    @Param('projectId') projectId: string,
    @Body(new ZodBody(CloseBaselineSchema)) body: CloseBaselineBody,
  ): Promise<BaselineResult> {
    return this.closeBaseline.execute({ projectId, ...body, closedById: auth.user.id });
  }

  @Get(`${P}/snapshots/:month`)
  @RequirePermission('snapshot:read')
  get(
    @Param('projectId') projectId: string,
    @Param('month', monthPipe) month: string,
    @Query(new ZodQuery<SnapshotQuery>(snapshotQueryFromParams)) query: SnapshotQuery,
  ): Promise<MonthEndSnapshot> {
    return this.snapshot.execute({ projectId, month, ...query });
  }

  @Get(`${P}/snapshots/:month/versions`)
  @RequirePermission('snapshot:read')
  listVersions(
    @Param('projectId') projectId: string,
    @Param('month', monthPipe) month: string,
    @Query(logTypeQuery) query: LogTypeQuery,
  ): Promise<SnapshotVersionList> {
    return this.versions.execute(projectId, month, query.logType);
  }

  @Get(`${P}/snapshots/:month/rows`)
  @RequirePermission('snapshot:read')
  listRows(
    @Param('projectId') projectId: string,
    @Param('month', monthPipe) month: string,
    @Query(new ZodQuery<SnapshotRowQuery>(snapshotRowQueryFromParams)) query: SnapshotRowQuery,
  ): Promise<SnapshotRowPage> {
    const { page, pageSize, ...key } = query;
    return this.rows.execute({ key: { projectId, month, ...key }, page, pageSize });
  }

  @Post(`${P}/snapshots/:month/close`)
  @RequirePermission('snapshot:close')
  async close(
    @Auth() auth: RequestAuth,
    @Param('projectId') projectId: string,
    @Param('month', monthPipe) month: string,
    @Body(new ZodBody(CloseMonthSchema)) body: CloseMonthBody,
  ): Promise<{ items: MonthEndSnapshot[] }> {
    const input = { projectId, month, closedById: auth.user.id, logType: body.logType };
    return { items: await this.closeMonth.execute(input) };
  }

  @Post(`${P}/snapshots/:month/reclose`)
  @RequirePermission('snapshot:reclose')
  async reclose(
    @Auth() auth: RequestAuth,
    @Param('projectId') projectId: string,
    @Param('month', monthPipe) month: string,
    @Body(new ZodBody(RecloseSnapshotSchema)) body: RecloseSnapshot,
  ): Promise<{ items: MonthEndSnapshot[] }> {
    const items = await this.recloseMonth.execute({
      projectId,
      month,
      closedById: auth.user.id,
      reason: body.reason,
      logType: body.logType,
    });
    return { items };
  }

  /** Closed months have no update or delete: PUT, PATCH and DELETE answer 405 (the contract suite checks it). */
  @Put(`${P}/snapshots/*rest`)
  @RequirePermission('snapshot:read')
  put(): never {
    return readOnly();
  }

  @Patch(`${P}/snapshots/*rest`)
  @RequirePermission('snapshot:read')
  patch(): never {
    return readOnly();
  }

  @Delete(`${P}/snapshots/*rest`)
  @RequirePermission('snapshot:read')
  remove(): never {
    return readOnly();
  }
}
