'use client';

import { useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { SyncRun } from '@innovo/contracts';
import { PROJECT_PARAM, writeProjectChoice } from '@/shared/filters';

/** The Upload Excel dialog; a finished import selects its project, and "Open register" goes there. */
export function useUploadFlow(projectId: string | null) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const select = (id: string) => {
    if (id === projectId) return;
    writeProjectChoice(id);
    router.replace(`${pathname}?${PROJECT_PARAM}=${encodeURIComponent(id)}`, { scroll: false });
  };
  const imported = (run: SyncRun) => {
    if (run.projectId !== null) select(run.projectId);
  };
  const openProject = (id: string, path: string) => {
    writeProjectChoice(id);
    router.push(`${path}?${PROJECT_PARAM}=${encodeURIComponent(id)}`);
  };
  return { open, setOpen, imported, openProject };
}
