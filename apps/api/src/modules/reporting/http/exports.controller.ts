import type { LogTypeQuery } from '@innovo/contracts';
import { Controller, Get, Header, Inject, Param, Query, StreamableFile } from '@nestjs/common';
import { ExcelExportRoute, RequirePermission } from '../../../common';
import { ExportMonthReport } from '../application/export-month-report';
import { ExportSnapshot, type ExportFile } from '../application/export-snapshot';
import { safeFileName } from '../../../platform/file-name';
import { logTypeQuery, monthPipe } from './params';

/** The name starts with the project code, which is data: a slash in it is part of the code, not of a path. */
const asDownload = (file: ExportFile): StreamableFile =>
  new StreamableFile(file.bytes, {
    type: file.contentType,
    disposition: `attachment; filename="${safeFileName(file.fileName.replace(/[\\/]/g, '_'))}"`,
  });

/**
 * Month-end exports: the frozen figures and rows of ONE log type of a closed month (D40) as .xlsx or .pdf, and its logs in
 * one PDF. Each file is built whole in memory, so every route goes through the export gate (503 SERVICE_BUSY when full).
 */
@Controller('projects/:projectId/snapshots/:month')
export class ExportsController {
  constructor(
    @Inject(ExportSnapshot) private readonly exporter: ExportSnapshot,
    @Inject(ExportMonthReport) private readonly report: ExportMonthReport,
  ) {}

  @Get('export.xlsx')
  @RequirePermission('snapshot:read')
  @ExcelExportRoute()
  @Header('cache-control', 'no-store')
  async xlsx(
    @Param('projectId') projectId: string,
    @Param('month', monthPipe) month: string,
    @Query(logTypeQuery) query: LogTypeQuery,
  ): Promise<StreamableFile> {
    return asDownload(await this.exporter.execute({ projectId, month, format: 'xlsx', ...query }));
  }

  @Get('report.pdf')
  @RequirePermission('snapshot:read')
  @ExcelExportRoute()
  @Header('cache-control', 'no-store')
  async allLogs(@Param('projectId') projectId: string, @Param('month', monthPipe) month: string): Promise<StreamableFile> {
    return asDownload(await this.report.execute(projectId, month));
  }

  @Get('export.pdf')
  @RequirePermission('snapshot:read')
  @ExcelExportRoute()
  @Header('cache-control', 'no-store')
  async pdf(
    @Param('projectId') projectId: string,
    @Param('month', monthPipe) month: string,
    @Query(logTypeQuery) query: LogTypeQuery,
  ): Promise<StreamableFile> {
    return asDownload(await this.exporter.execute({ projectId, month, format: 'pdf', ...query }));
  }
}
