import {
  subcontractorLogsQueryFromParams,
  subcontractorQueryFromParams,
  type SubcontractorDirectory,
  type SubcontractorLogs,
  type SubcontractorLogsQuery,
  type SubcontractorProfile,
  type SubcontractorQuery,
} from '@innovo/contracts';
import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { Auth, HeavyRoute, RequirePermission, ZodQuery, type RequestAuth } from '../../../common';
import { GetSubcontractorDirectory, GetSubcontractorLogs, GetSubcontractorProfile } from '../application/subcontractors';

const subcontractorQuery = new ZodQuery<SubcontractorQuery>(subcontractorQueryFromParams);
const logsQuery = new ZodQuery<SubcontractorLogsQuery>(subcontractorLogsQueryFromParams);

/**
 * Subcontractor drill-down (D42, ADR-0015 C): validation with the contract schema, one use case call, nothing else.
 * Every route reads the visible projects' rows: heavy portfolio routes behind the concurrency gate (D68).
 */
@Controller('portfolio/subcontractors')
@HeavyRoute()
export class SubcontractorsController {
  constructor(
    @Inject(GetSubcontractorDirectory) private readonly directory: GetSubcontractorDirectory,
    @Inject(GetSubcontractorProfile) private readonly profile: GetSubcontractorProfile,
    @Inject(GetSubcontractorLogs) private readonly logs: GetSubcontractorLogs,
  ) {}

  @Get()
  @RequirePermission('kpis:read')
  async list(
    @Auth() auth: RequestAuth,
    @Query(subcontractorQuery) query: SubcontractorQuery,
  ): Promise<SubcontractorDirectory> {
    return this.directory.execute({ visibleProjectIds: await auth.visibleProjectIds(), query });
  }

  @Get(':subcontractorKey')
  @RequirePermission('kpis:read')
  async get(
    @Auth() auth: RequestAuth,
    @Param('subcontractorKey') key: string,
    @Query(subcontractorQuery) query: SubcontractorQuery,
  ): Promise<SubcontractorProfile> {
    return this.profile.execute(key, { visibleProjectIds: await auth.visibleProjectIds(), query });
  }

  @Get(':subcontractorKey/logs')
  @RequirePermission('kpis:read')
  async listLogs(
    @Auth() auth: RequestAuth,
    @Param('subcontractorKey') key: string,
    @Query(logsQuery) query: SubcontractorLogsQuery,
  ): Promise<SubcontractorLogs> {
    return this.logs.execute(key, { visibleProjectIds: await auth.visibleProjectIds(), query });
  }
}
