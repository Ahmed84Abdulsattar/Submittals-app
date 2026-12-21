import type { LogTypeQuery, PortfolioCloseQueued, PortfolioSnapshot } from '@innovo/contracts';
import { Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { Auth, RequirePermission, type RequestAuth } from '../../../common';
import { ClosePortfolioMonth } from '../application/close-month';
import { GetPortfolioSnapshot } from '../application/get-portfolio-snapshot';
import { logTypeQuery, monthPipe } from './params';

/** The portfolio view of a closed month (sum of the project snapshots) and the admin "close all projects". */
@Controller('portfolio/snapshots')
export class PortfolioSnapshotsController {
  constructor(
    @Inject(GetPortfolioSnapshot) private readonly snapshot: GetPortfolioSnapshot,
    @Inject(ClosePortfolioMonth) private readonly closeAll: ClosePortfolioMonth,
  ) {}

  @Get(':month')
  @RequirePermission('snapshot:read')
  async get(
    @Auth() auth: RequestAuth,
    @Param('month', monthPipe) month: string,
    @Query(logTypeQuery) query: LogTypeQuery,
  ): Promise<PortfolioSnapshot> {
    return this.snapshot.execute({ month, logType: query.logType, visibleProjectIds: await auth.visibleProjectIds() });
  }

  /** M4: 202, the projects whose month got a close job; the worker closes them (`reporting.close-month`). */
  @Post(':month/close')
  @HttpCode(202)
  @RequirePermission('snapshot:close')
  async close(@Auth() auth: RequestAuth, @Param('month', monthPipe) month: string): Promise<PortfolioCloseQueued> {
    return this.closeAll.execute({ month, closedById: auth.user.id, visibleProjectIds: await auth.visibleProjectIds() });
  }
}
