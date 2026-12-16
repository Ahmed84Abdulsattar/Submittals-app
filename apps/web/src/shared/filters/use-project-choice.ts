'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useSyncExternalStore } from 'react';
import type { ProjectSummary } from '@innovo/contracts';
import { hrefOf, replaceUrl } from '../navigation';
import { PROJECT_PARAM, readProjectChoice, resolveProjectChoice, writeProjectChoice } from './project-choice-store';
import { useProjectOptions, type ProjectOptions } from './use-project-options';

const subscribe = (): (() => void) => () => undefined;

export interface ProjectChoice extends ProjectOptions {
  /** The chosen project: `?project=<id>`, else the one chosen earlier in this tab, else the first. Null while loading. */
  projectId: string | null;
  select: (projectId: string) => void;
}

/**
 * Project picker state for the tabs that show one project at a time (Progress, Packages). `prefer` names the projects the
 * tab has something to show for: without a choice of the user, the first of those opens.
 */
export function useProjectChoice(prefer: (project: ProjectSummary) => boolean = () => true): ProjectChoice {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const stored = useSyncExternalStore(subscribe, readProjectChoice, () => null);
  const list = useProjectOptions(false);
  const wanted = new URLSearchParams(search).get(PROJECT_PARAM) ?? stored;
  const byDefault = list.projects.find(prefer)?.id ?? null;
  const ids = list.projects.map((p) => p.id);
  const projectId = resolveProjectChoice(ids, wanted !== null && ids.includes(wanted) ? wanted : byDefault);

  const select = useCallback(
    (id: string) => {
      const next = new URLSearchParams(search);
      next.set(PROJECT_PARAM, id);
      writeProjectChoice(id);
      replaceUrl(hrefOf(pathname, next));
    },
    [pathname, search],
  );
  return { ...list, projectId, select };
}
