'use client';

import { useQuery } from '@tanstack/react-query';
import type { ProjectSummary } from '@innovo/contracts';
import { queryKeys, useApiClient } from '../api';
import { filterMessages } from './messages';
import type { ProjectOption } from './project-select';

export interface ProjectOptions {
  projects: readonly ProjectSummary[];
  options: ProjectOption[];
  isLoading: boolean;
  error: Error | null;
  retry: () => void;
}

/**
 * The projects to pick from: `portfolio` lists the ACTIVE projects (the portfolio dashboard), otherwise every project
 * the caller may see (the same list the current-project provider uses, so the cache is shared).
 */
export function useProjectOptions(portfolio: boolean): ProjectOptions {
  const client = useApiClient();
  const query = useQuery({
    queryKey: portfolio ? queryKeys.portfolioProjects() : queryKeys.projects(),
    queryFn: () => (portfolio ? client.listPortfolioProjects() : client.listProjects()),
  });
  const projects = query.data?.items ?? [];
  return {
    projects,
    options: projects.map((p) => ({
      value: p.id,
      label: p.status === 'PENDING' ? `${p.name} ${filterMessages.pendingSuffix}` : p.name,
      thumb: { code: p.code, image: p.image },
    })),
    isLoading: query.isPending,
    error: query.error,
    retry: () => void query.refetch(),
  };
}
