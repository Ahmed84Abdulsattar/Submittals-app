import {
  LOG_TYPES,
  SubcontractorDirectorySchema,
  SubcontractorLogsSchema,
  SubcontractorProfileSchema,
  type SubcontractorDirectory,
  type SubcontractorLogs,
  type SubcontractorLogsQuery,
  type SubcontractorProfile,
  type SubcontractorQuery,
} from '@innovo/contracts';
import {
  combineSubcontractorLogs,
  computeSubcontractorProfile,
  subcontractorDirectory,
  subcontractorLogPart,
  type IdentifiedProjectRows,
  type IsoDate,
  type KpiOptions,
} from '@innovo/domain';
import { kpiFilterOf } from './filters';
import { kpiRows } from './kpis';
import type { ProjectData } from './project-data';

/**
 * Subcontractor pages (D42, ADR-0015 C): every figure comes from @innovo/domain; this file only maps to the contracts.
 * One log type (`query.logType`), the ACTIVE projects the caller may see (picked by the route).
 */

export interface SubcontractorRequest {
  readonly projects: readonly ProjectData[];
  /** The query without `projectIds` (the route has already picked the projects). */
  readonly query: Omit<SubcontractorQuery, 'projectIds'>;
  readonly today: IsoDate;
}

function sourcesOf(request: SubcontractorRequest): IdentifiedProjectRows[] {
  return request.projects.map((p) => ({
    ...kpiRows(p, request.today),
    projectId: p.project.id,
  }));
}

function optionsOf(request: SubcontractorRequest): KpiOptions {
  return { today: request.today, filter: kpiFilterOf(request.query) };
}

/** GET /portfolio/subcontractors. */
export function buildSubcontractorDirectory(request: SubcontractorRequest): SubcontractorDirectory {
  const items = subcontractorDirectory(sourcesOf(request), optionsOf(request));
  return SubcontractorDirectorySchema.parse({ items });
}

/** GET /portfolio/subcontractors/{key}; null when the key has no latest row in scope (or is "(none)"). */
export function buildSubcontractorProfile(
  request: SubcontractorRequest,
  key: string,
): SubcontractorProfile | null {
  const profile = computeSubcontractorProfile(sourcesOf(request), key, optionsOf(request));
  if (profile === null) return null;
  const byId = new Map(request.projects.map((p) => [p.project.id, p.project]));
  return SubcontractorProfileSchema.parse({
    ...profile,
    logType: request.query.logType,
    projects: profile.projects.map((p) => ({
      ...p,
      code: byId.get(p.projectId)?.code ?? '',
      name: byId.get(p.projectId)?.name ?? '',
    })),
  });
}

/** GET /portfolio/subcontractors/{key}/logs; null when no log in scope names them (or the key is "(none)"). */
export function buildSubcontractorLogs(
  request: Omit<SubcontractorRequest, 'query'> & { readonly query: Omit<SubcontractorLogsQuery, 'projectIds'> },
  key: string,
): SubcontractorLogs | null {
  const parts = LOG_TYPES.map((logType) => {
    const scoped = { ...request, query: { ...request.query, logType } };
    return subcontractorLogPart(sourcesOf(scoped), key, logType, optionsOf(scoped));
  });
  const logs = combineSubcontractorLogs(key, parts);
  return logs === null ? null : SubcontractorLogsSchema.parse(logs);
}
