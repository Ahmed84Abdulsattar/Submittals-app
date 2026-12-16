import { SaveMonthReportSchema, type MonthReport, type SaveMonthReport as SaveBody } from '@innovo/contracts';
import { Body, Controller, Get, Inject, Param, Put } from '@nestjs/common';
import { Auth, RequirePermission, ZodBody, type RequestAuth } from '../../../common';
import { GetMonthReport, SaveMonthReport } from '../application/month-report';
import { monthPipe } from './params';

/** The written month-end report (ADR-0010 A4). Confirming it is POST .../snapshots/{month}/close. */
@Controller('projects/:projectId/month-reports')
export class MonthReportsController {
  constructor(
    @Inject(GetMonthReport) private readonly report: GetMonthReport,
    @Inject(SaveMonthReport) private readonly save: SaveMonthReport,
  ) {}

  @Get(':month')
  @RequirePermission('snapshot:read')
  get(
    @Auth() auth: RequestAuth,
    @Param('projectId') projectId: string,
    @Param('month', monthPipe) month: string,
  ): Promise<MonthReport> {
    return this.report.execute({ projectId, month, canClose: auth.permissions.includes('snapshot:close') });
  }

  @Put(':month')
  @RequirePermission('snapshot:close')
  put(
    @Auth() auth: RequestAuth,
    @Param('projectId') projectId: string,
    @Param('month', monthPipe) month: string,
    @Body(new ZodBody(SaveMonthReportSchema)) body: SaveBody,
  ): Promise<MonthReport> {
    return this.save.execute({ projectId, month, text: body.text, reason: body.reason ?? null, savedById: auth.user.id });
  }
}
