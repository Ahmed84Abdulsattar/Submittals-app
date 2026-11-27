import {
  logTypeQueryFromParams,
  portfolioFiltersFromParams,
  portfolioQueryFromParams,
  type FilterOptions,
  type LogTypeQuery,
  type PortfolioFilters,
  type PortfolioSubmittalQuery,
  type SubmittalPage,
} from '@innovo/contracts';
import { Controller, Get, Inject, Param, Query, Res, StreamableFile, UseInterceptors } from '@nestjs/common';
import type { Response } from 'express';
import { Auth, HeavyExportRoute, HeavyRoute, RequirePermission, ZodQuery, type RequestAuth } from '../../../common';
import { contentDisposition } from '../../files';
import { ExportPortfolioRegister } from '../application/export-register';
import { GetFilterOptions, ListPortfolioSubmittals } from '../application/portfolio-queries';
import { SubmittalsErrorInterceptor } from './submittals-error.interceptor';

/** The register across projects and the distinct filter values of one project. Thin. */
@Controller()
@UseInterceptors(SubmittalsErrorInterceptor)
export class PortfolioController {
  constructor(
    @Inject(ListPortfolioSubmittals) private readonly portfolio: ListPortfolioSubmittals,
    @Inject(GetFilterOptions) private readonly options: GetFilterOptions,
    @Inject(ExportPortfolioRegister) private readonly exportPortfolio: ExportPortfolioRegister,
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

  /** The portfolio register of one log type as .xlsx (the Register on "All projects"). */
  @Get('portfolio/exports/submittals')
  @RequirePermission('submittals:read')
  @HeavyExportRoute()
  async exportPortfolioSubmittals(
    @Auth() auth: RequestAuth,
    @Query(new ZodQuery(portfolioFiltersFromParams)) filters: PortfolioFilters,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const file = await this.exportPortfolio.execute(await auth.visibleProjectIds(), filters);
    response.set({
      'Content-Type': file.contentType,
      'Content-Disposition': contentDisposition(file.fileName),
      'Content-Length': String(file.bytes.byteLength),
    });
    return new StreamableFile(file.bytes);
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
