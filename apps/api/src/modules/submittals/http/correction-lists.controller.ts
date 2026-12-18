import {
  correctionFiltersFromParams,
  portfolioCorrectionFiltersFromParams,
  portfolioCorrectionQueryFromParams,
  type CorrectionFilters,
  type CorrectionPage,
  type PortfolioCorrectionFilters,
  type PortfolioCorrectionQuery,
} from '@innovo/contracts';
import { Controller, Get, Inject, Param, Query, Res, StreamableFile, UseInterceptors } from '@nestjs/common';
import type { Response } from 'express';
import { Auth, RequirePermission, ZodQuery, type RequestAuth } from '../../../common';
import { contentDisposition } from '../../../platform/file-name';
import type { RegisterExport } from '../application/export-register';
import { ExportCorrections, ListCorrections } from '../application/list-corrections';
import { assertMayReview } from './may-review-conflicts';
import { SubmittalsErrorInterceptor } from './submittals-error.interceptor';

function download(file: RegisterExport, response: Response): StreamableFile {
  response.set({
    'Content-Type': file.contentType,
    'Content-Disposition': contentDisposition(file.fileName),
    'Content-Length': String(file.bytes.byteLength),
    'X-Content-Type-Options': 'nosniff',
  });
  return new StreamableFile(file.bytes);
}

/** The Corrections page: the list across projects, and the .xlsx of one project or of all. */
@Controller()
@UseInterceptors(SubmittalsErrorInterceptor)
export class CorrectionListsController {
  constructor(
    @Inject(ListCorrections) private readonly list: ListCorrections,
    @Inject(ExportCorrections) private readonly exporter: ExportCorrections,
  ) {}

  @Get('portfolio/corrections')
  @RequirePermission('submittals:read')
  async listPortfolio(
    @Auth() auth: RequestAuth,
    @Query(new ZodQuery(portfolioCorrectionQueryFromParams)) query: PortfolioCorrectionQuery,
  ): Promise<CorrectionPage> {
    assertMayReview(auth, query.status);
    return this.list.execute(await auth.visibleProjectIds(), query);
  }

  @Get('portfolio/exports/corrections')
  @RequirePermission('submittals:read')
  async exportPortfolio(
    @Auth() auth: RequestAuth,
    @Query(new ZodQuery(portfolioCorrectionFiltersFromParams)) filters: PortfolioCorrectionFilters,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    assertMayReview(auth, filters.status);
    return download(await this.exporter.execute(await auth.visibleProjectIds(), filters), response);
  }

  @Get('projects/:projectId/exports/corrections')
  @RequirePermission('submittals:read')
  async exportProject(
    @Auth() auth: RequestAuth,
    @Param('projectId') projectId: string,
    @Query(new ZodQuery(correctionFiltersFromParams)) filters: CorrectionFilters,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    assertMayReview(auth, filters.status);
    return download(await this.exporter.execute([projectId], filters), response);
  }
}
