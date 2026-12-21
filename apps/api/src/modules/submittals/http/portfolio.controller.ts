import {
  logTypeQueryFromParams,
  portfolioQueryFromParams,
  portfolioUpdatesQueryFromParams,
  type FilterOptions,
  type LogTypeQuery,
  type PortfolioSubmittalQuery,
  type PortfolioUpdates,
  type PortfolioUpdatesQuery,
  type SubmittalPage,
} from '@innovo/contracts';
import { Controller, Get, Inject, Param, Query, UseInterceptors } from '@nestjs/common';
import { Auth, HeavyRoute, RequirePermission, ZodQuery, type RequestAuth } from '../../../common';
import { GetFilterOptions, ListPortfolioSubmittals } from '../application/portfolio-queries';
import { GetPortfolioUpdates } from '../application/project-updates';
import { SubmittalsErrorInterceptor } from './submittals-error.interceptor';

/** The register across projects and the distinct filter values of one project or of all. Thin. */
@Controller()
@UseInterceptors(SubmittalsErrorInterceptor)
export class PortfolioController {
  constructor(
    @Inject(ListPortfolioSubmittals) private readonly portfolio: ListPortfolioSubmittals,
    @Inject(GetFilterOptions) private readonly options: GetFilterOptions,
    @Inject(GetPortfolioUpdates) private readonly updates: GetPortfolioUpdates,
  ) {}

  @Get('portfolio/submittals')
  @RequirePermission('submittals:read')
  @HeavyRoute()
  async listPortfolio(
    @Auth() auth: RequestAuth,
    @Query(new ZodQuery(portfolioQueryFromParams)) query: PortfolioSubmittalQuery,
  ): Promise<SubmittalPage> {
    return this.portfolio.execute(await auth.visibleProjectIds(), query);
  }

  @Get('portfolio/updates')
  @RequirePermission('submittals:read')
  @HeavyRoute()
  async portfolioUpdates(
    @Auth() auth: RequestAuth,
    @Query(new ZodQuery(portfolioUpdatesQueryFromParams)) query: PortfolioUpdatesQuery,
  ): Promise<PortfolioUpdates> {
    return this.updates.execute(await auth.visibleProjectIds(), query);
  }

  @Get('portfolio/filter-options')
  @RequirePermission('submittals:read')
  @HeavyRoute()
  async portfolioFilterOptions(
    @Auth() auth: RequestAuth,
    @Query(new ZodQuery(logTypeQueryFromParams)) query: LogTypeQuery,
  ): Promise<FilterOptions> {
    return this.options.acrossProjects(await auth.visibleProjectIds(), query.logType);
  }

  @Get('projects/:projectId/filter-options')
  @RequirePermission('submittals:read')
  filterOptions(
    @Param('projectId') projectId: string,
    @Query(new ZodQuery(logTypeQueryFromParams)) query: LogTypeQuery,
  ): Promise<FilterOptions> {
    return this.options.execute(projectId, query.logType);
  }
}
