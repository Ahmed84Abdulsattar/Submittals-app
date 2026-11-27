'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useSyncExternalStore } from 'react';
import { hrefOf, replaceUrl } from '../navigation';
import { PROJECT_PARAM, readProjectChoice, resolveProjectChoice, writeProjectChoice } from './project-choice-store';
import { useProjectOptions, type ProjectOptions } from './use-project-options';

const subscribe = (): (() => void) => () => undefined;

export interface ProjectChoice extends ProjectOptions {
  /** The chosen project: `?project=<id>`, else the one chosen earlier in this tab, else the first. Null while loading. */
  projectId: string | null;
  select: (projectId: string) => void;
}

/** Project picker state for the tabs that show one project at a time (Progress, Subcontractors). */
export function useProjectChoice(): ProjectChoice {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const stored = useSyncExternalStore(subscribe, readProjectChoice, () => null);
  const list = useProjectOptions(false);
  const wanted = new URLSearchParams(search).get(PROJECT_PARAM) ?? stored;
  const projectId = resolveProjectChoice(list.projects.map((p) => p.id), wanted);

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
