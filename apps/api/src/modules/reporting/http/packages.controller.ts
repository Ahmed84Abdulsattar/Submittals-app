import type { LogTypeQuery, PackageBreakdown } from '@innovo/contracts';
import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { RequirePermission } from '../../../common';
import { GetProjectPackages } from '../application/get-packages';
import { logTypeQuery } from './params';

/** Packages of one project and one log (ADR-0023): validation with the contract schema, one use case call. */
@Controller('projects/:projectId/packages')
export class PackagesController {
  constructor(@Inject(GetProjectPackages) private readonly packages: GetProjectPackages) {}

  @Get()
  @RequirePermission('kpis:read')
  get(@Param('projectId') projectId: string, @Query(logTypeQuery) query: LogTypeQuery): Promise<PackageBreakdown> {
    return this.packages.execute(projectId, query.logType);
  }
}
