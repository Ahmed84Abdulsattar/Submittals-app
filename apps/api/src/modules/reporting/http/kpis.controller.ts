import { filtersFromParams, portfolioFiltersFromParams, type KpiSummary, type PortfolioFilters, type SubmittalFilters } from '@innovo/contracts';
import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { Auth, HeavyRoute, RequirePermission, ZodQuery, type RequestAuth } from '../../../common';
import { GetPortfolioKpis, GetProjectKpis } from '../application/get-kpis';

/** KPI endpoints: validation with the contract schema, one use case call, nothing else. */
@Controller()
export class KpisController {
  constructor(
    @Inject(GetProjectKpis) private readonly projectKpis: GetProjectKpis,
    @Inject(GetPortfolioKpis) private readonly portfolioKpis: GetPortfolioKpis,
  ) {}

  @Get('projects/:projectId/kpis')
  @RequirePermission('kpis:read')
  project(
    @Param('projectId') projectId: string,
    @Query(new ZodQuery<SubmittalFilters>(filtersFromParams)) filters: SubmittalFilters,
  ): Promise<KpiSummary> {
    return this.projectKpis.execute(projectId, filters);
  }

  @Get('portfolio/kpis')
  @RequirePermission('kpis:read')
  @HeavyRoute()
  async portfolio(
    @Auth() auth: RequestAuth,
    @Query(new ZodQuery<PortfolioFilters>(portfolioFiltersFromParams)) filters: PortfolioFilters,
  ): Promise<KpiSummary> {
    return this.portfolioKpis.execute({ visibleProjectIds: await auth.visibleProjectIds(), filters });
  }
}
