import { exportQueryFromParams, type SubmittalExportQuery } from '@innovo/contracts';
import { Controller, Get, Inject, Param, Query, Res, StreamableFile, UseInterceptors } from '@nestjs/common';
import type { Response } from 'express';
import { ExcelExportRoute, RequirePermission, ZodQuery } from '../../../common';
import { contentDisposition } from '../../../platform/file-name';
import { ExportRegister } from '../application/export-register';
import { SubmittalsErrorInterceptor } from './submittals-error.interceptor';

/** `/api/projects/:projectId/exports/submittals`: one project's register as .xlsx, the list filters and whole months (ADR-0031). */
@Controller('projects/:projectId/exports')
@UseInterceptors(SubmittalsErrorInterceptor)
export class ExportsController {
  constructor(@Inject(ExportRegister) private readonly exportRegister: ExportRegister) {}

  @Get('submittals')
  @RequirePermission('submittals:read')
  @ExcelExportRoute()
  async exportSubmittals(
    @Param('projectId') projectId: string,
    @Query(new ZodQuery(exportQueryFromParams)) query: SubmittalExportQuery,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const file = await this.exportRegister.execute(projectId, query);
    response.set({
      'Content-Type': file.contentType,
      'Content-Disposition': contentDisposition(file.fileName),
      'Content-Length': String(file.bytes.byteLength),
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(file.bytes);
  }
}
