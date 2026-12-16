import { PackageBreakdownSchema, type LogType, type PackageBreakdown } from '@innovo/contracts';
import { computePackageKpis, type IsoDate } from '@innovo/domain';
import { fileLastSavedAt, kpiRows } from './kpis';
import type { ProjectData } from './project-data';

/** GET /projects/{id}/packages (ADR-0023): every figure comes from @innovo/domain. */
export function buildPackageBreakdown(data: ProjectData, logType: LogType, today: IsoDate): PackageBreakdown {
  return PackageBreakdownSchema.parse({
    ...computePackageKpis(kpiRows(data, today), logType, { today }),
    projectId: data.project.id,
    logType,
    reportDate: today,
    fileLastSavedAt: fileLastSavedAt([data], logType),
  });
}
