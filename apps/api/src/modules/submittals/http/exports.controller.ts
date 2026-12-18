import { filtersFromParams, type SubmittalFilters } from '@innovo/contracts';
import { Controller, Get, Inject, Param, Query, Res, StreamableFile, UseInterceptors } from '@nestjs/common';
import type { Response } from 'express';
import { RequirePermission, ZodQuery } from '../../../common';
import { contentDisposition } from '../../../platform/file-name';
import { ExportRegister } from '../application/export-register';
import { SubmittalsErrorInterceptor } from './submittals-error.interceptor';

/** `/api/projects/:projectId/exports/submittals`: the register as .xlsx with the same filters as the list. */
@Controller('projects/:projectId/exports')
@UseInterceptors(SubmittalsErrorInterceptor)
export class ExportsController {
  constructor(@Inject(ExportRegister) private readonly exportRegister: ExportRegister) {}

  @Get('submittals')
  @RequirePermission('submittals:read')
  async exportSubmittals(
    @Param('projectId') projectId: string,
    @Query(new ZodQuery(filtersFromParams)) filters: SubmittalFilters,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const file = await this.exportRegister.execute(projectId, filters);
    response.set({
      'Content-Type': file.contentType,
      'Content-Disposition': contentDisposition(file.fileName),
      'Content-Length': String(file.bytes.byteLength),
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(file.bytes);
  }
}
