'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useSyncExternalStore } from 'react';
import type { ProjectSummary } from '@innovo/contracts';
import { hrefOf, replaceUrl } from '../navigation';
import { PROJECT_PARAM, readStoredProject, resolveProjectChoice, writeProjectChoice } from './project-choice-store';
import { projectNamed } from './project-link';
import { useProjectOptions, type ProjectOptions } from './use-project-options';

const subscribe = (): (() => void) => () => undefined;

export interface ProjectChoice extends ProjectOptions {
  /** The chosen project: `?project=<id>` (or its code, until the shell writes the id), else the one chosen earlier in this tab, else the first. Null while loading. */
  projectId: string | null;
  select: (projectId: string) => void;
}

/** The query string of the page, and a way to write another project into it (`''` takes it out). */
function useProjectInUrl(): { search: string; select: (projectId: string) => void } {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const select = useCallback(
    (id: string) => {
      const next = new URLSearchParams(search);
      if (id === '') next.delete(PROJECT_PARAM);
      else {
        next.set(PROJECT_PARAM, id);
        writeProjectChoice(id);
      }
      replaceUrl(hrefOf(pathname, next));
    },
    [pathname, search],
  );
  return { search, select };
}

/**
 * Project picker state for a page outside the scope bar that always works on one project (Import). `prefer` names the projects the
 * tab has something to show for: without a choice of the user, the first of those opens.
 */
export function useProjectChoice(prefer: (project: ProjectSummary) => boolean = () => true): ProjectChoice {
  const { search, select } = useProjectInUrl();
  const stored = useSyncExternalStore(subscribe, readStoredProject, () => null);
  const list = useProjectOptions(false);
  const named = projectNamed(list.projects, new URLSearchParams(search).get(PROJECT_PARAM) ?? '');
  const chosen = named ?? list.projects.find((p) => p.id === stored) ?? list.projects.find(prefer);
  const projectId = resolveProjectChoice(list.projects.map((p) => p.id), chosen?.id ?? null);
  return { ...list, projectId, select };
}

/**
 * The project of a page in the scope bar's scope: `?project=` only, never a remembered one. Null and `''` mean All
 * projects: Log changes then shows every project, Progress and Packages ask for one (ADR-0026).
 */
export function useProjectOrAll(): ProjectChoice {
  const { search, select } = useProjectInUrl();
  const list = useProjectOptions(false);
  const named = projectNamed(list.projects, new URLSearchParams(search).get(PROJECT_PARAM) ?? '');
  return { ...list, projectId: named?.id ?? null, select };
}
