import {
  subcontractorQueryFromParams,
  type SubcontractorDirectory,
  type SubcontractorProfile,
  type SubcontractorQuery,
} from '@innovo/contracts';
import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { Auth, HeavyRoute, RequirePermission, ZodQuery, type RequestAuth } from '../../../common';
import { GetSubcontractorDirectory, GetSubcontractorProfile } from '../application/subcontractors';

const subcontractorQuery = new ZodQuery<SubcontractorQuery>(subcontractorQueryFromParams);

/**
 * Subcontractor drill-down (D42, ADR-0015 C): validation with the contract schema, one use case call, nothing else.
 * Both routes read every visible project's rows: heavy portfolio routes behind the concurrency gate (D68).
 */
@Controller('portfolio/subcontractors')
@HeavyRoute()
export class SubcontractorsController {
  constructor(
    @Inject(GetSubcontractorDirectory) private readonly directory: GetSubcontractorDirectory,
    @Inject(GetSubcontractorProfile) private readonly profile: GetSubcontractorProfile,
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
}
