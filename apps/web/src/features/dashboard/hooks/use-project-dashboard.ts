'use client';

import type { Project, ProjectSummary } from '@innovo/contracts';
import { useFilterOptions, useProjectOptions, type FilterOptionsState, type ProjectOptions, type ReportFilters } from '@/shared/filters';
import { useProjectDetail, useProjectKpis, type DashboardData } from './use-dashboard-kpis';

export interface ProjectDashboard extends DashboardData {
  /** The list the project was looked up in (loading and error of the lookup are in `lookup`). */
  lookup: ProjectOptions;
  /** The project named by the route; undefined while loading or when there is none. */
  summary: ProjectSummary | undefined;
  project: Project | undefined;
  options: FilterOptionsState;
}

/** Everything the project dashboard needs: the project found by its code, its settings, filter lists and KPIs. */
export function useProjectDashboard(projectCode: string, filters: ReportFilters): ProjectDashboard {
  const lookup = useProjectOptions(false);
  const summary = lookup.projects.find((p) => p.code.toLowerCase() === projectCode.toLowerCase());
  const projectId = summary?.id ?? null;
  const project = useProjectDetail(projectId);
  const options = useFilterOptions(projectId === null ? [] : [projectId], filters.logType);
  const kpis = useProjectKpis(projectId, filters);
  return { ...kpis, lookup, summary, project, options };
}
