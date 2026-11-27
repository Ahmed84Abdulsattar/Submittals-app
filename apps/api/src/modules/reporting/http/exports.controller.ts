import type { LogTypeQuery } from '@innovo/contracts';
import { Controller, Get, Header, Inject, Param, Query, StreamableFile } from '@nestjs/common';
import { RequirePermission } from '../../../common';
import { ExportSnapshot, type ExportFile } from '../application/export-snapshot';
import { logTypeQuery, monthPipe, safeFileName } from './params';

const asDownload = (file: ExportFile): StreamableFile =>
  new StreamableFile(file.bytes, {
    type: file.contentType,
    disposition: `attachment; filename="${safeFileName(file.fileName)}"`,
  });

/** Month-end exports: the frozen figures and rows of ONE log type of a closed month (D40) as .xlsx or .pdf. */
@Controller('projects/:projectId/snapshots/:month')
export class ExportsController {
  constructor(@Inject(ExportSnapshot) private readonly exporter: ExportSnapshot) {}

  @Get('export.xlsx')
  @RequirePermission('snapshot:read')
  @Header('cache-control', 'no-store')
  async xlsx(
    @Param('projectId') projectId: string,
    @Param('month', monthPipe) month: string,
    @Query(logTypeQuery) query: LogTypeQuery,
  ): Promise<StreamableFile> {
    return asDownload(await this.exporter.execute({ projectId, month, format: 'xlsx', ...query }));
  }

  @Get('export.pdf')
  @RequirePermission('snapshot:read')
  @Header('cache-control', 'no-store')
  async pdf(
    @Param('projectId') projectId: string,
    @Param('month', monthPipe) month: string,
    @Query(logTypeQuery) query: LogTypeQuery,
  ): Promise<StreamableFile> {
    return asDownload(await this.exporter.execute({ projectId, month, format: 'pdf', ...query }));
  }
}
