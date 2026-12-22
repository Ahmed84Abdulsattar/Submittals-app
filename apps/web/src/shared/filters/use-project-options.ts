'use client';

import { useQuery } from '@tanstack/react-query';
import type { ProjectSummary } from '@innovo/contracts';
import { queryKeys, useApiClient } from '../api';
import { useProjects } from '../project/use-projects';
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
 * the caller may see (the list the side panel reads too, so the answer is shared).
 */
export function useProjectOptions(portfolio: boolean): ProjectOptions {
  const client = useApiClient();
  const visible = useProjects(!portfolio);
  const active = useQuery({
    queryKey: queryKeys.portfolioProjects(),
    queryFn: () => client.listPortfolioProjects(),
    enabled: portfolio,
  });
  const query = portfolio ? active : visible;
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
