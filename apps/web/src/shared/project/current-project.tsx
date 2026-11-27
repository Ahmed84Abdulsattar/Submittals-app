'use client';

import { useQuery } from '@tanstack/react-query';
import { usePathname } from 'next/navigation';
import { createContext, useContext, useMemo, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import type { Project, ProjectSummary } from '@innovo/contracts';
import { queryKeys, useApiClient } from '../api';
import { MissingProviderError } from '../errors';
import { readProjectChoice, resolveProjectChoice } from '../filters/project-choice-store';

export interface CurrentProject {
  /** Null until the project list has loaded (or when it failed / is empty). */
  projectId: string | null;
  /** The full project (header facts, settings); undefined while it loads. */
  project: Project | undefined;
  isLoading: boolean;
  error: Error | null;
  /** Reloads the project list (and the project) after an error. */
  retry: () => void;
}

const CurrentProjectContext = createContext<CurrentProject | null>(null);

function subscribe(onChange: () => void): () => void {
  window.addEventListener('popstate', onChange);
  return () => window.removeEventListener('popstate', onChange);
}

/** The `?project=<id>` override; the server render and first paint use no override, so prerendering never depends on the URL. */
function useProjectOverride(): string | null {
  usePathname(); // re-read after in-app navigation, which fires no popstate
  return useSyncExternalStore(subscribe, readProjectChoice, () => null);
}

/**
 * An unknown or forgotten project id falls back to the first project, as on the Progress and Subcontractors tabs. With no
 * choice, the first project that has a Shop Drawing log comes first, so a page opens on Shop Drawings by default (D45).
 */
function resolve(list: readonly ProjectSummary[] | undefined, override: string | null): string | null {
  if (!list) return null;
  const ids = list.map((p) => p.id);
  const withShopDrawings = list.find((p) => p.logTypes.includes('SD'));
  const preferred = withShopDrawings ? [withShopDrawings.id, ...ids.filter((id) => id !== withShopDrawings.id)] : ids;
  return resolveProjectChoice(preferred, override);
}

/** Provides the project every screen works on: the first project, or the one named by `?project=<id>`. */
export function CurrentProjectProvider({ children }: { children: ReactNode }) {
  const client = useApiClient();
  const override = useProjectOverride();
  const list = useQuery({ queryKey: queryKeys.projects(), queryFn: () => client.listProjects() });
  const id = resolve(list.data?.items, override);
  const detail = useQuery({
    queryKey: queryKeys.project(id ?? ''),
    queryFn: () => client.getProject(id ?? ''),
    enabled: id !== null,
  });
  const refetchList = list.refetch;
  const refetchDetail = detail.refetch;

  const value = useMemo<CurrentProject>(
    () => ({
      projectId: id,
      project: detail.data,
      isLoading: list.isPending || (id !== null && detail.isPending),
      error: list.error ?? detail.error,
      retry: () => void (list.error ? refetchList() : refetchDetail()),
    }),
    [id, detail.data, list.isPending, detail.isPending, list.error, detail.error, refetchList, refetchDetail],
  );
  return <CurrentProjectContext.Provider value={value}>{children}</CurrentProjectContext.Provider>;
}

export function useCurrentProject(): CurrentProject {
  const value = useContext(CurrentProjectContext);
  if (value === null) throw new MissingProviderError('CurrentProjectProvider');
  return value;
}
